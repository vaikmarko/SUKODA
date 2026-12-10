import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/desk/money.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// A fake server for Konto's money reads and „Märgi arve saadetuks“ as functions/haldus.js answers them: earned,
/// billing/invoices and invoices/mark, which keeps the marks as core.toggleInvoicedHome does. `mode` says how the next
/// mark answers: 'ok', 'lost' (written, then 500), 'offline' (nothing reaches it), 'bad' (400 with the server's
/// sentence) or 'unauth' (401). Plan osa 5c.
class Server {
  final invoicedMonths = <String, dynamic>{};
  String mode = 'ok';

  /// The next reads: 'ok', 'refused' (500 with a JSON body), 'html' (Hosting's 502 page, no JSON) or 'offline'
  String earnedMode = 'ok', invoicesMode = 'ok';
  int earnedCents = 1250;
  List<Map<String, dynamic>> invoices = [
    {'id': 'in_2', 'number': 'SUK-0002', 'amount': 9, 'currency': 'eur', 'paidAt': '2026-12-05T08:00:00.000Z', 'pdf': 'https://pay.stripe.com/x/pdf', 'url': 'https://invoice.stripe.com/x'},
  ];

  /// Every mark waits for it
  Completer<void>? postGate;

  /// GET /me and GET earned wait for these; each answers what the server held when the request came
  Completer<void>? meGate, earnedGate;
  final bodies = <Map<String, dynamic>>[];

  Future<http.Response> answer(http.Request req) async {
    final path = req.url.path;
    if (path == '/api/haldus/auth/validate') return json(200, {'valid': true});
    if (path == '/api/haldus/me') {
      final me = deskMe(const []);
      (me['provider'] as Map<String, dynamic>)['invoicedMonths'] = jsonDecode(jsonEncode(invoicedMonths));
      final gate = meGate;
      if (gate != null) await gate.future;
      return json(200, me);
    }
    if (path == '/api/haldus/earned') {
      if (earnedMode == 'offline') throw const SocketException('lost');
      final cents = earnedCents, gate = earnedGate;
      if (gate != null) await gate.future;
      if (earnedMode == 'html') return http.Response('<html>502 Bad Gateway</html>', 502);
      return earnedMode == 'refused' ? json(500, {'error': 'Server error'}) : json(200, {'cents': cents});
    }
    if (path == '/api/haldus/billing/invoices') {
      if (invoicesMode == 'offline') throw const SocketException('lost');
      return invoicesMode == 'refused' ? json(500, {'error': 'Server error'}) : json(200, {'invoices': invoices});
    }
    if (path != '/api/haldus/invoices/mark') return json(404, {'error': 'Not found'});
    if (postGate != null) await postGate!.future;
    if (mode == 'unauth') return json(401, {'error': 'Unauthorized'});
    if (mode == 'offline') throw const SocketException('lost');
    if (mode == 'bad') return json(400, {'error': {'et': 'Vigased andmed', 'en': 'The data is not valid.'}});
    final b = jsonDecode(req.body) as Map<String, dynamic>;
    bodies.add(b);
    final list = {...((invoicedMonths[b['month']] as List?) ?? const [])};
    final has = b['invoiced'] is bool ? b['invoiced'] as bool : !list.contains(b['orderId']);
    if (has) {
      list.add(b['orderId']);
    } else {
      list.remove(b['orderId']);
    }
    if (list.isEmpty) {
      invoicedMonths.remove(b['month']);
    } else {
      invoicedMonths[b['month'] as String] = [...list];
    }
    return mode == 'lost' ? json(500, {'error': 'Server error'}) : json(200, {'success': true, 'invoiced': has, 'invoicedMonths': invoicedMonths});
  }
}

const netFail = 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.';

Future<Rig> rigFor(Server s) async {
  final rig = Rig(session: Session('d' * 40, desk: true), clock: TestClock(DateTime.utc(2026, 12, 10, 10)).call, answer: s.answer);
  await rig.state.start();
  rig.calls.clear();
  return rig;
}

void main() {
  test('Märgi arve saadetuks sends invoiced: true and puts the answer\'s marks on the desk without a load', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.markInvoiced('2026-12', 'o1');
    await settle();
    expect(rig.paths, ['POST /api/haldus/invoices/mark']);
    expect(rig.body(0), {'month': '2026-12', 'orderId': 'o1', 'invoiced': true});
    expect(desk.view.isInvoiced('2026-12', 'o1'), isTrue);
    expect(desk.busyId, '');
    expect(desk.toast, '');
    // Again: the server's toggle would take it off; `true` writes the same (plan osa 5c, Veebist erineb)
    await desk.markInvoiced('2026-12', 'o1');
    expect(s.invoicedMonths, {'2026-12': ['o1']});
    expect(desk.view.isInvoiced('2026-12', 'o1'), isTrue);
  });

  test('a lost mark is said in a toast and loads, so the screen shows the mark that landed', () async {
    final s = Server()..mode = 'lost';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.markInvoiced('2026-11', 'o1');
    expect(desk.toast, 'Salvestamine ei õnnestunud. Proovi uuesti.');
    await settle();
    expect(rig.paths, ['POST /api/haldus/invoices/mark', 'GET /api/haldus/me']);
    expect(desk.view.isInvoiced('2026-11', 'o1'), isTrue);
    s.mode = 'offline';
    rig.calls.clear();
    await desk.markInvoiced('2026-11', 'o1');
    expect(desk.toast, netFail);
    await settle();
    expect(rig.paths, ['POST /api/haldus/invoices/mark', 'GET /api/haldus/me']);
  });

  test('a refused mark says the server\'s sentence in a toast and loads nothing', () async {
    final s = Server()..mode = 'bad';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.markInvoiced('2026-12', 'o1');
    await settle();
    expect(desk.toast, 'Vigased andmed');
    expect(rig.paths, ['POST /api/haldus/invoices/mark']);
    expect(desk.view.isInvoiced('2026-12', 'o1'), isFalse);
  });

  test('a second press while a mark runs sends nothing, and a home with no order or month sends nothing', () async {
    final s = Server()..postGate = Completer<void>();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final first = desk.markInvoiced('2026-12', 'o1');
    await settle();
    expect(desk.busyId, 'invoice:2026-12:o1');
    await desk.markInvoiced('2026-12', 'o2');
    await desk.markInvoiced('2026-12', 'o1');
    s.postGate!.complete();
    await first;
    await desk.markInvoiced('2026-12', '');
    await desk.markInvoiced('', 'o1');
    expect(rig.paths, ['POST /api/haldus/invoices/mark']);
  });

  test('401 on a mark ends quietly', () async {
    final s = Server()..mode = 'unauth';
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    await desk.markInvoiced('2026-12', 'o1');
    expect(desk.toast, '');
  });

  test('Konto\'s reads: both at once; a refused Teenitud keeps its sum, an offline one or one with no JSON is 0, refused invoices stay', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    expect(desk.earnedCents, isNull);
    expect(desk.invoices, isEmpty);
    // The invoices go while Teenitud still waits for its answer
    final gate = s.earnedGate = Completer<void>();
    final reads = desk.loadMoney();
    await settle();
    expect(rig.paths.toSet(), {'GET /api/haldus/earned', 'GET /api/haldus/billing/invoices'});
    s.earnedGate = null;
    gate.complete();
    await reads;
    expect(desk.earnedCents, 1250);
    expect(desk.invoices.single['number'], 'SUK-0002');
    // As the web's loadEarned and loadInvoices: an answer that is not ok changes nothing, no answer is 0 earned
    s
      ..earnedMode = 'refused'
      ..invoicesMode = 'refused';
    await desk.loadMoney();
    expect(desk.earnedCents, 1250);
    expect(desk.invoices, hasLength(1));
    s
      ..earnedMode = 'offline'
      ..invoicesMode = 'offline';
    await desk.loadMoney();
    expect(desk.earnedCents, 0);
    expect(desk.invoices, hasLength(1));
    // Hosting's error page is no JSON: the web's res.json() throws and its catch sets 0
    s
      ..earnedMode = 'ok'
      ..invoicesMode = 'ok';
    await desk.loadMoney();
    expect(desk.earnedCents, 1250);
    s.earnedMode = 'html';
    await desk.loadMoney();
    expect(desk.earnedCents, 0);
    // Neither says anything
    expect(desk.toast, '');
    expect(desk.error, '');
    expect(desk.loadError, '');
  });

  test('Konto\'s reads take no lock: they go while a mark runs', () async {
    final s = Server()..postGate = Completer<void>();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final mark = desk.markInvoiced('2026-12', 'o1');
    await settle();
    await desk.loadMoney();
    expect(desk.earnedCents, 1250);
    s.postGate!.complete();
    await mark;
    expect(rig.paths.where((p) => p.startsWith('GET')).toSet(), {'GET /api/haldus/earned', 'GET /api/haldus/billing/invoices'});
  });

  test('a load on its way when a mark lands is made again: its older answer does not take the mark away', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final gate = s.meGate = Completer<void>();
    final pull = desk.load();
    await settle();
    s.meGate = null;
    await desk.markInvoiced('2026-12', 'o1');
    expect(desk.view.isInvoiced('2026-12', 'o1'), isTrue);
    gate.complete();
    await pull;
    await settle();
    expect(rig.paths, ['GET /api/haldus/me', 'POST /api/haldus/invoices/mark', 'GET /api/haldus/me']);
    expect(desk.view.isInvoiced('2026-12', 'o1'), isTrue);
  });

  test('an older Konto read never overwrites a newer one', () async {
    final s = Server();
    final rig = await rigFor(s);
    final desk = rig.state.desk!;
    final gate = s.earnedGate = Completer<void>();
    s.earnedCents = 100;
    final first = desk.loadMoney();
    await settle();
    s
      ..earnedGate = null
      ..earnedCents = 200;
    await desk.loadMoney();
    expect(desk.earnedCents, 200);
    gate.complete();
    await first;
    expect(desk.earnedCents, 200);
    expect(rig.paths.where((p) => p == 'GET /api/haldus/earned'), hasLength(2));
  });
}

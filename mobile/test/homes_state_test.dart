import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:sukoda/app_state.dart';
import 'package:sukoda/desk/desk_state.dart';
import 'package:sukoda/desk/homes.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

/// The fake server's homes: the own client o1 she added, and o2 where she is a specialist who does not manage it
class Homes {
  final homes = <Map<String, dynamic>>[
    {'id': 'o1', 'name': 'Kristiina Tammekivi', 'email': 'kristiina@example.test', 'status': 'paid', 'source': 'manual', 'canEditHome': true},
    {'id': 'o2', 'name': 'Jaan Kask', 'email': 'jaan@example.test', 'status': 'paid', 'source': 'stripe', 'canEditHome': false, 'role': 'handyman'},
  ];
  int links = 0;

  /// customers/archive as haldus.js:4900 writes it: her own home ends, a home she does not manage leaves her list
  http.Response archive(Map<String, dynamic> body) {
    final c = homes.where((h) => h['id'] == body['orderId']).firstOrNull;
    if (c == null) return json(404, {'error': {'et': 'Klienti ei leitud', 'en': 'Client not found'}});
    if (c['canEditHome'] == true) {
      c['status'] = 'cancelled';
    } else {
      homes.remove(c);
    }
    return json(200, {'success': true, 'cancelledVisits': 0});
  }
}

Future<Rig> homesRig(Homes h, {FutureOr<http.Response?> Function(http.Request req)? answer}) async {
  final rig = Rig(
    session: Session('d' * 40, desk: true),
    clock: TestClock(DateTime.utc(2026, 12, 10, 7)).call,
    answer: (req) async {
      if (req.url.path == '/api/haldus/auth/validate') return json(200, {'valid': true});
      final own = await answer?.call(req);
      if (own != null) return own;
      if (req.url.path == '/api/haldus/me') {
        return json(200, {
          ...deskMe(const []),
          'customers': [for (final c in h.homes) Map<String, dynamic>.of(c)],
        });
      }
      return json(404, {});
    },
  );
  await rig.state.start();
  expect(rig.state.phase, Phase.desk);
  return rig;
}

Map<String, dynamic> bodyOf(http.Request req) => jsonDecode(req.body) as Map<String, dynamic>;
List<http.Request> postsTo(Rig rig, String path) => [for (final c in rig.calls) if (c.method == 'POST' && c.url.path == path) c];
Map<String, dynamic> home(DeskState desk, String id) => desk.view.customers.firstWhere((c) => c['id'] == id);

const archivePath = '/api/haldus/customers/archive';
const resendPath = '/api/haldus/customers/resend-portal';

void main() {
  test('a resent link comes back and the toast names the e-mail', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) {
      if (req.url.path != resendPath) return null;
      h.links++;
      return json(200, {'success': true, 'inviteUrl': 'https://sukoda.app/minu?s=${bodyOf(req)['orderId']}${h.links}'});
    });
    final desk = rig.state.desk!;
    expect(await desk.resendPortal(home(desk, 'o1')), 'https://sukoda.app/minu?s=o11');
    expect(desk.toast, rig.state.t('desk.linkResent', {'email': 'kristiina@example.test'}));
    expect(bodyOf(postsTo(rig, resendPath).single), {'orderId': 'o1'});
    expect(desk.busyId, isEmpty);
  });

  test('a lost answer on resend says netFail and sends nothing more by itself', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) {
      if (req.url.path != resendPath) return null;
      // The server wrote the session and mailed; the answer is lost on the way back
      h.links++;
      throw const SocketException('lost');
    });
    final desk = rig.state.desk!;
    expect(await desk.resendPortal(home(desk, 'o1')), isNull);
    expect(desk.toast, rig.state.t('desk.netFail'));
    await settle();
    expect(postsTo(rig, resendPath), hasLength(1));
    expect(h.links, 1);
  });

  test('a home with no e-mail says the server\'s sentence', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) {
      if (req.url.path != resendPath) return null;
      return json(400, {'error': {'et': 'Kliendil ei ole e-posti aadressi', 'en': 'The client has no e-mail address.'}});
    });
    final desk = rig.state.desk!;
    expect(await desk.resendPortal(home(desk, 'o1')), isNull);
    expect(desk.toast, 'Kliendil ei ole e-posti aadressi');
  });

  test('ending a client posts once and says it', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) => req.url.path == archivePath ? h.archive(bodyOf(req)) : null);
    final desk = rig.state.desk!;
    expect(await desk.archiveCustomer(home(desk, 'o1')), isTrue);
    expect(desk.toast, rig.state.t('desk.clientEndedToast'));
    expect(bodyOf(postsTo(rig, archivePath).single), {'orderId': 'o1'});
    await settle();
    // The list reloads behind the closed card: the home is there, ended
    expect(home(desk, 'o1')['status'], 'cancelled');
    expect(desk.view.statusText(home(desk, 'o1')), rig.state.t('desk.clientEnded'));
  });

  for (final kind in ['lost', '500', '404']) {
    test('a $kind answer on ending that landed says it', () async {
      final h = Homes();
      var first = true;
      final rig = await homesRig(h, answer: (req) {
        if (req.url.path != archivePath) return null;
        final res = h.archive(bodyOf(req));
        if (!first) return res;
        first = false;
        if (kind == 'lost') throw const SocketException('lost');
        if (kind == '500') return json(500, {'error': 'Internal'});
        // A repeat on a home she has left: the first went through, its answer did not
        return h.archive(bodyOf(req));
      });
      final desk = rig.state.desk!;
      final id = kind == '404' ? 'o2' : 'o1';
      expect(await desk.archiveCustomer(home(desk, id)), isTrue);
      expect(desk.toast, rig.state.t('desk.clientEndedToast'));
      expect(postsTo(rig, archivePath), hasLength(1));
    });
  }

  // The refusal a desk can meet: another specialist added the home meanwhile (haldus.js 403)
  test('a refused ending says the server\'s sentence and keeps the home', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) {
      if (req.url.path != archivePath) return null;
      return json(403, {'error': {'et': 'Koostöö saab lõpetada ainult kodu lisanud spetsialist.', 'en': 'Only the specialist who added the home can end the partnership.'}});
    });
    final desk = rig.state.desk!;
    expect(await desk.archiveCustomer(home(desk, 'o1')), isFalse);
    expect(desk.toast, 'Koostöö saab lõpetada ainult kodu lisanud spetsialist.');
    expect(home(desk, 'o1')['status'], 'paid');
    expect(postsTo(rig, archivePath), hasLength(1));
  });

  test('a lost answer on ending that did not land says netFail', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) {
      if (req.url.path == archivePath) throw const SocketException('lost');
      return null;
    });
    final desk = rig.state.desk!;
    expect(await desk.archiveCustomer(home(desk, 'o1')), isFalse);
    expect(desk.toast, rig.state.t('desk.netFail'));
    expect(home(desk, 'o1')['status'], 'paid');
    expect(desk.busyId, isEmpty);
  });

  test('a specialist who does not manage the home ends only her part and the home leaves the list', () async {
    final h = Homes();
    final rig = await homesRig(h, answer: (req) => req.url.path == archivePath ? h.archive(bodyOf(req)) : null);
    final desk = rig.state.desk!;
    expect(await desk.archiveCustomer(home(desk, 'o2')), isTrue);
    await settle();
    expect(desk.view.customers.map((c) => c['id']), ['o1']);
  });

  test('a second action waits for the first: ending while a link is sent posts nothing', () async {
    final h = Homes();
    final gate = Completer<void>();
    final rig = await homesRig(h, answer: (req) async {
      if (req.url.path == resendPath) {
        await gate.future;
        return json(200, {'success': true, 'inviteUrl': 'https://sukoda.app/minu?s=x'});
      }
      return req.url.path == archivePath ? h.archive(bodyOf(req)) : null;
    });
    final desk = rig.state.desk!;
    final sending = desk.resendPortal(home(desk, 'o1'));
    await settle();
    expect(desk.busyId, 'resend o1');
    expect(await desk.archiveCustomer(home(desk, 'o1')), isFalse);
    gate.complete();
    await sending;
    expect(postsTo(rig, archivePath), isEmpty);
  });
}

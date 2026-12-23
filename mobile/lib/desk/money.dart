import '../dates.dart';
import '../riik.dart';
import 'account.dart';
import 'homes.dart';
import 'requests.dart';
import 'today.dart';

// today.dart keeps these private: JavaScript truthiness for the web's `a || b`
bool _truthy(Object? v) => !(v == null || v == false || v == '' || v == 0 || (v is double && v.isNaN));
String _str(Object? v) => _truthy(v) ? '$v' : '';
List<Map<String, dynamic>> _maps(Object? v) => v is List ? [for (final x in v) if (x is Map<String, dynamic>) x] : const [];
int _cents(Object? v) => v is num ? v.round() : 0;

/// The statement downloadInvoiceCsv makes: the file's name and its text, the byte-order mark in front
typedef Statement = ({String name, String text});

/// Kuu kokkuvõte, Teenitud, Pakett and Kutsu kolleeg (haldus.html 530–564, 661–687, 792–848; plan osa 5c): the page's
/// methods and template expressions with the same names, pinned to it by functions/test/fixtures/desk-money.json
extension Money on DeskView {
  Map<String, dynamic> get billing => me['billing'] is Map<String, dynamic> ? me['billing'] as Map<String, dynamic> : const {};

  /// /me's invoice: last month and this month in the desk's zone, own homes only (core.invoiceSummary)
  List<Map<String, dynamic>> get invoiceMonths => _maps((me['invoice'] as Map?)?['months']);

  bool get hasOwnClients => customers.any((c) => _truthy(c['ownHome']));
  String get currentMonthKey => todayStr.length < 7 ? '' : todayStr.substring(0, 7);

  /// The months the arrows walk: the answer's and this month, sorted
  List<String> get monthChoices =>
      {...invoiceMonths.map((m) => _str(m['month'])), currentMonthKey}.where((m) => m.isNotEmpty).toList()..sort();

  /// monthIndex -1, or one out of the list, is the newest month
  int monthPos(int index) {
    final n = monthChoices.length;
    return index >= 0 && index < n ? index : n - 1;
  }

  Map<String, dynamic> monthBlock(int index) {
    final choices = monthChoices;
    final pos = monthPos(index);
    final month = pos >= 0 && pos < choices.length ? choices[pos] : currentMonthKey;
    return invoiceMonths.where((m) => m['month'] == month).firstOrNull ?? {'month': month, 'cents': 0, 'homes': const <Object>[]};
  }

  int get currentMonthCents => _cents(invoiceMonths.where((m) => m['month'] == currentMonthKey).firstOrNull?['cents']);

  /// „Novembri kokkuvõte“: Estonian needs the genitive, the others take the month as Intl names it alone
  String monthGenitive(String month) {
    final n = month.length < 7 ? 0 : int.tryParse(month.substring(5, 7)) ?? 0;
    if (n < 1 || n > 12) return '';
    if (lang == 'et') {
      return const ['jaanuari', 'veebruari', 'märtsi', 'aprilli', 'mai', 'juuni', 'juuli', 'augusti', 'septembri', 'oktoobri', 'novembri', 'detsembri'][n - 1];
    }
    return monthLong(month, lang);
  }

  /// Konto's month row (661)
  String get monthRowLabel => capFirst(t('desk.monthRow', {'month': monthGenitive(currentMonthKey)}));

  /// countWord (3364): the number and its word, Russian with its three forms
  String countWord(int n, String kind) {
    const forms = {
      'et': {'visit': ['visiit', 'visiiti'], 'home': ['kodu', 'kodu'], 'time': ['kord', 'korda']},
      'en': {'visit': ['visit', 'visits'], 'home': ['home', 'homes'], 'time': ['time', 'times']},
      'ru': {'visit': ['визит', 'визита', 'визитов'], 'home': ['дом', 'дома', 'домов'], 'time': ['раз', 'раза', 'раз']},
      'es': {'visit': ['visita', 'visitas'], 'home': ['casa', 'casas'], 'time': ['vez', 'veces']},
    };
    final f = forms[lang]?[kind] ?? const ['', ''];
    if (lang == 'ru') {
      final m10 = n % 10;
      final m100 = n % 100;
      return '$n ${f[m10 == 1 && m100 != 11 ? 0 : (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 1 : 2)]}';
    }
    return '$n ${n == 1 ? f[0] : f[1]}';
  }

  List<Map<String, dynamic>> monthHomes(Map<String, dynamic> block) => _maps(block['homes']);
  List<Map<String, dynamic>> _lines(Map<String, dynamic> home) => _maps(home['lines']);

  /// „5 visiiti · 2 kodu“: flowers are no visit
  String monthCountLine(Map<String, dynamic> block) {
    final homes = monthHomes(block);
    final visits = homes.fold(0, (sum, h) => sum + _lines(h).where((l) => l['serviceId'] != 'flowers').length);
    return '${countWord(visits, 'visit')} · ${countWord(homes.length, 'home')}';
  }

  /// „3 korda · lilled“
  String homeCountLine(Map<String, dynamic> home) {
    final lines = _lines(home);
    final times = lines.where((l) => l['serviceId'] != 'flowers').length;
    final flowers = lines.any((l) => l['serviceId'] == 'flowers');
    return [if (times > 0) countWord(times, 'time'), if (flowers) t('desk.flowersWord').toLowerCase()].join(' · ');
  }

  /// A home's side: its sum, or „Hinnas sees“ / „hind kokkuleppel“
  String homeSum(Map<String, dynamic> block, Map<String, dynamic> home) => _truthy(home['cents'])
      ? sumShort(_cents(home['cents']))
      : sumWord(InvoiceBlock(_str(block['month']), home['cents'], _lines(home)));

  bool isInvoiced(String month, Object? orderId) {
    final map = provider?['invoicedMonths'];
    return map is Map && map[month] is List && (map[month] as List).contains(orderId);
  }

  /// „Arve saadetud“ under the sum, or the link that marks it. An old visit with no orderId (grouped by its name) has
  /// neither; a home its resident deleted keeps its orderId and both
  bool homeSent(String month, Map<String, dynamic> home) => _truthy(home['orderId']) && isInvoiced(month, home['orderId']);
  bool homeToMark(String month, Map<String, dynamic> home) => _truthy(home['orderId']) && !isInvoiced(month, home['orderId']);

  /// downloadInvoiceCsv (3319): every cell quoted, CRLF lines. In euros `;` between, the header in Estonian in every
  /// language and a catalogue service by its Estonian name; in dollars and pounds a comma, and all in the desk's language
  Statement statement(Map<String, dynamic> block) {
    String cell(Object? v) => '"${(v ?? '').toString().replaceAll('"', '""')}"';
    final month = _str(block['month']);
    final euro = currency == 'EUR';
    final sep = euro ? ';' : ',';
    final head = euro ? ['Kuu', 'Klient', 'Kuupäev', 'Teenus', 'Summa EUR', 'Staatus'] : t('desk.csvHead').split(',');
    if (!euro) head[4] = '${head[4]} $currency';
    final rows = [head.map(cell).join(sep)];
    for (final home in monthHomes(block)) {
      final sent = isInvoiced(month, home['orderId']) ? t('desk.invoiceSentDone') : '';
      for (final line in _lines(home)) {
        final name = euro ? line['name'] : nameOf(line);
        final svc = _truthy(name) ? name : t('desk.svcSignCleaning');
        final digits = (_cents(line['cents']) / 100).toStringAsFixed(2);
        final sum = _truthy(line['cents'])
            ? (euro ? digits.replaceFirst('.', ',') : digits)
            : (_truthy(line['included']) ? t('desk.includedPrice') : '');
        rows.add([month, home['customerName'], dateOf(line['at']), svc, sum, sent].map(cell).join(sep));
      }
    }
    return (name: 'sukoda-$month.csv', text: '\uFEFF${rows.join('\r\n')}');
  }

  /// Teenitud's side (3279): card money, which SUKODA takes in euros in every country, always with its cents
  String earnedLabel(int cents) => moneyText(cents, 'EUR', withCents: true);

  /// „· 2 / 5 kodu“, the word agreeing with the last number
  String get planHomes {
    final homes = _cents(billing['homes']);
    final limit = _cents(billing['limit']);
    return '· ${limit > 0 ? '$homes / ${countWord(limit, 'home')}' : countWord(homes, 'home')}';
  }

  String get planName => inLang(billing['planNames'], billing['planName']);

  /// Konto's Pakett row (2487): a failed payment, and only then, says so
  String get planRowText => billing['status'] == 'past_due' ? capFirst(t('desk.pastDue')) : '$planName $planHomes';

  String get planRenewal {
    if (!_truthy(billing['hasSubscription']) || !_truthy(billing['periodEnd'])) return '';
    final date = fmtDateShort(billing['periodEnd']);
    final line = t(_truthy(billing['cancelAtPeriodEnd']) ? 'desk.endsOn' : 'desk.renews', {'date': date});
    return billing['status'] == 'past_due' ? '$line · ${t('desk.pastDue')}' : line;
  }

  /// Pakett's line under its title (795): the plan, its homes, when it renews or ends, a free month's last day
  String get planLine => [
        '$planName $planHomes',
        if (_truthy(billing['hasSubscription']) && _truthy(billing['periodEnd'])) ' · $planRenewal',
        if (_truthy(billing['grantUntil']) && !_truthy(billing['hasSubscription']))
          ' · ${t('desk.freeUntil', {'date': fmtDateShort(billing['grantUntil'])})}',
      ].join();

  /// An invoice's row (816): „5. märts · SUK-0002“ and „9,00 €“
  String invoiceRow(Map<String, dynamic> inv) => '${fmtDateShort(inv['paidAt'])} · ${_str(inv['number']).isNotEmpty ? inv['number'] : _str(inv['id'])}';
  String invoiceAmount(Map<String, dynamic> inv) =>
      '${((inv['amount'] as num?) ?? 0).toStringAsFixed(2).replaceFirst('.', ',')} €';

  /// The app links the invoice's PDF only: a paid invoice has one, and the web's fallback is Stripe's invoice page
  String? invoicePdf(Map<String, dynamic> inv) => _truthy(inv['pdf']) ? '${inv['pdf']}' : null;

  String? get colleagueUrl => _truthy(me['colleagueUrl']) ? '${me['colleagueUrl']}' : null;
  List<Map<String, dynamic>> get colleagues => _maps(me['colleagues']);
  String colleagueSide(Map<String, dynamic> c) => t(_truthy(c['rewarded']) ? 'desk.colleagueRewarded' : 'desk.colleagueWaiting');
}

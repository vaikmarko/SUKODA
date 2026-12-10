import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sukoda/api.dart';
import 'package:sukoda/session.dart';

import 'fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('a token left from an earlier install is removed on the first start, kept after that', () async {
    FlutterSecureStorage.setMockInitialValues({'sukoda_token': 'a' * 40, 'sukoda_desk': '1'});
    final prefs = MemoryPrefs();
    final store = SecureSessionStore(prefs);
    expect(await store.read(), isNull, reason: 'a reinstall signs in again');
    expect(prefs.values['sukoda_installed'], '1');
    await store.write(Session('b' * 40, desk: true));
    final again = await SecureSessionStore(prefs).read();
    expect(again?.token, 'b' * 40, reason: 'the next start keeps the session');
    expect(again?.desk, isTrue);
    await store.write(Session('c' * 40, desk: false));
    expect((await store.read())?.desk, isFalse);
    await store.clear();
    expect(await store.read(), isNull);
  });

  test('a release build talks https only', () {
    expect(Api.baseFor('', release: true), 'https://sukoda.ee');
    expect(Api.baseFor('http://10.0.2.2:5055', release: true), 'https://sukoda.ee');
    expect(Api.baseFor('https://staging.sukoda.test', release: true), 'https://staging.sukoda.test');
    expect(Api.baseFor('http://10.0.2.2:5055', release: false), 'http://10.0.2.2:5055');
    expect(Api.baseFor('', release: false), 'https://sukoda.ee');
  });
}

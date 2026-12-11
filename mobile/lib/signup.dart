// Ava oma töölaud (haldus.html:60–111, plan osa 5e): the web desk's signup logic the app copies

/// zoneInEstonia (haldus.html:2067): Tallinn, or a zone that names no place (UTC), for which the server stores no
/// country. Elsewhere the desk opens for cleaning and the form offers no trades (lõik 5.1).
bool zoneInEstonia(String? zone) {
  final z = zone ?? '';
  return z == 'Europe/Tallinn' || !z.contains('/') || z.startsWith('Etc/');
}

/// toggleSignupService (haldus.html:2069): a trade on or off, and the last one stays on
void toggleTrade(List<String> services, String id) {
  if (services.contains(id)) {
    if (services.length > 1) services.remove(id);
  } else {
    services.add(id);
  }
}

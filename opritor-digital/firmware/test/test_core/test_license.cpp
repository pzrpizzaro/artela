#include <cstring>
#include <string>

#include "License.h"
#include "Sha256.h"
#include "doctest.h"

#if __has_include("keygen_vectors.h")
#include "keygen_vectors.h"
#define HAVE_KEYGEN_VECTORS 1
#endif

using namespace opritor;

TEST_CASE("SHA-256: vectori FIPS 180-4") {
  uint8_t d[32];
  Sha256::hash(reinterpret_cast<const uint8_t*>("abc"), 3, d);
  CHECK(Sha256::hex(d, 32) == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  Sha256::hash(nullptr, 0, d);
  CHECK(Sha256::hex(d, 32) == "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  const char* m = "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq";
  Sha256::hash(reinterpret_cast<const uint8_t*>(m), std::strlen(m), d);
  CHECK(Sha256::hex(d, 32) == "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  // 1.000.000 x 'a' in bucati de lungimi diferite
  Sha256 s;
  std::string chunk(997, 'a');
  size_t left = 1000000;
  while (left) {
    size_t n = left < chunk.size() ? left : chunk.size();
    s.update(reinterpret_cast<const uint8_t*>(chunk.data()), n);
    left -= n;
  }
  s.finish(d);
  CHECK(Sha256::hex(d, 32) == "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
}

TEST_CASE("HMAC-SHA256: RFC 4231") {
  uint8_t out[32];
  // cazul 2
  hmacSha256(reinterpret_cast<const uint8_t*>("Jefe"), 4,
             reinterpret_cast<const uint8_t*>("what do ya want for nothing?"), 28, out);
  CHECK(Sha256::hex(out, 32) == "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
  // cazul 6: cheie de 131 octeti (> bloc)
  uint8_t key[131];
  std::memset(key, 0xaa, sizeof(key));
  const char* msg = "Test Using Larger Than Block-Size Key - Hash Key First";
  hmacSha256(key, sizeof(key), reinterpret_cast<const uint8_t*>(msg), std::strlen(msg), out);
  CHECK(Sha256::hex(out, 32) == "60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54");
}

TEST_CASE("licenta: generare/verificare, format, toleranta la introducere") {
  License lic("secret-test");
  const std::string chip = "A1B2C3D4E5F6";
  std::string k = lic.generate(chip);
  REQUIRE(k.size() == 19);
  CHECK(k[4] == '-');
  CHECK(k[9] == '-');
  CHECK(k[14] == '-');
  CHECK(lic.verify(chip, k));
  std::string lower;
  for (char c : k)
    if (c != '-') lower.push_back(static_cast<char>(std::tolower(static_cast<unsigned char>(c))));
  CHECK(lic.verify(chip, lower));
  CHECK(lic.verify(chip, " " + k.substr(0, 9) + " " + k.substr(10) + " "));
  CHECK_FALSE(lic.verify("A1B2C3D4E5F7", k));
  CHECK_FALSE(License("alt-secret").verify(chip, k));
  CHECK_FALSE(lic.verify(chip, ""));
  CHECK_FALSE(lic.verify(chip, "AAAA-AAAA-AAAA-AAA"));
  CHECK_FALSE(lic.verify(chip, "AAAA-AAAA-AAAA-AAA!"));
  std::string bad = k;
  bad[0] = bad[0] == 'A' ? 'B' : 'A';
  CHECK_FALSE(lic.verify(chip, bad));
  CHECK(License::normalize("o1b8-aaaa-aaaa-aaaa") == "OIBBAAAAAAAAAAAA");
  std::string ap = lic.apPassword(chip);
  CHECK(ap.size() == 10);
  CHECK(ap != lic.apPassword("A1B2C3D4E5F7"));
}

TEST_CASE("licenta: compatibilitate cu tools/keygen.py (secret de dezvoltare)") {
  License lic;  // secretul implicit de build (dev)
  if (License::isDevSecret()) {
    CHECK(lic.generate("A1B2C3D4E5F6") == "UCRR-XPNI-4I3F-F7WW");
    CHECK(lic.apPassword("A1B2C3D4E5F6") == "ccnx6cykpf");
  }
}

#ifdef HAVE_KEYGEN_VECTORS
TEST_CASE("licenta: vectori generati acum de keygen.py verificati de C++") {
  int n = 0;
  for (const auto& v : kKeygenVectors) {
    License lic(v.secret);
    CHECK(lic.generate(v.chip) == v.key);
    CHECK(lic.verify(v.chip, v.key));
    CHECK(lic.apPassword(v.chip) == v.ap);
    ++n;
  }
  CHECK(n >= 10);
}
#endif

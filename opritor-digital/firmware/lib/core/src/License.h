// Opritor Digital - licentiere offline.
//
// cheie = base32( HMAC-SHA256(secret, "OPRITOR-PRO:" + chipId)[0..9] )  -> 16 caractere
// format afisat: XXXX-XXXX-XXXX-XXXX (alfabet RFC 4648: A-Z, 2-7).
// La introducere sunt tolerate: litere mici, spatii, cratime, 0->O, 1->I, 8->B.
// Parola AP implicita (eticheta) = base32(HMAC(secret, "OPRITOR-AP:" + chipId))[0..9], litere mici.
// Secretul se injecteaza la build: -DOPRITOR_VENDOR_SECRET="..." (tools/pio_secret.py).
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

#ifndef OPRITOR_VENDOR_SECRET
#define OPRITOR_VENDOR_SECRET "opritor-dev-secret-NU-PENTRU-PRODUCTIE"
#define OPRITOR_DEV_SECRET 1
#endif

namespace opritor {

class License {
 public:
  explicit License(std::string secret = OPRITOR_VENDOR_SECRET) : secret_(std::move(secret)) {}

  std::string generate(const std::string& chipId) const;       // XXXX-XXXX-XXXX-XXXX
  bool verify(const std::string& chipId, const std::string& key) const;
  std::string apPassword(const std::string& chipId) const;     // 10 caractere
  static std::string normalize(const std::string& key);        // 16 caractere sau ""
  static std::string base32(const uint8_t* data, size_t len);  // fara padding
  static bool isDevSecret();

 private:
  std::string raw(const std::string& prefix, const std::string& chipId, size_t chars) const;
  std::string secret_;
};

}  // namespace opritor

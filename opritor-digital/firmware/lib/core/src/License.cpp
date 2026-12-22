#include "License.h"

#include <cctype>

#include "Sha256.h"

namespace opritor {

bool License::isDevSecret() {
#ifdef OPRITOR_DEV_SECRET
  return true;
#else
  return false;
#endif
}

std::string License::base32(const uint8_t* data, size_t len) {
  static const char* A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  std::string out;
  uint32_t buffer = 0;
  int bits = 0;
  for (size_t i = 0; i < len; ++i) {
    buffer = (buffer << 8) | data[i];
    bits += 8;
    while (bits >= 5) {
      out.push_back(A[(buffer >> (bits - 5)) & 31]);
      bits -= 5;
    }
  }
  if (bits > 0) out.push_back(A[(buffer << (5 - bits)) & 31]);
  return out;
}

std::string License::raw(const std::string& prefix, const std::string& chipId, size_t chars) const {
  std::string msg = prefix + chipId;
  uint8_t mac[Sha256::kDigest];
  hmacSha256(reinterpret_cast<const uint8_t*>(secret_.data()), secret_.size(),
             reinterpret_cast<const uint8_t*>(msg.data()), msg.size(), mac);
  return base32(mac, 10).substr(0, chars);  // 10 octeti = 80 biti = 16 caractere
}

std::string License::generate(const std::string& chipId) const {
  std::string k = raw("OPRITOR-PRO:", chipId, 16);
  return k.substr(0, 4) + "-" + k.substr(4, 4) + "-" + k.substr(8, 4) + "-" + k.substr(12, 4);
}

std::string License::apPassword(const std::string& chipId) const {
  std::string p = raw("OPRITOR-AP:", chipId, 10);
  for (auto& c : p) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return p;
}

std::string License::normalize(const std::string& key) {
  std::string out;
  for (char ch : key) {
    unsigned char c = static_cast<unsigned char>(ch);
    if (c == '-' || c == ' ' || c == '\t') continue;
    c = static_cast<unsigned char>(std::toupper(c));
    if (c == '0') c = 'O';
    if (c == '1') c = 'I';
    if (c == '8') c = 'B';
    if (!((c >= 'A' && c <= 'Z') || (c >= '2' && c <= '7'))) return "";
    out.push_back(static_cast<char>(c));
  }
  return out.size() == 16 ? out : "";
}

bool License::verify(const std::string& chipId, const std::string& key) const {
  const std::string n = normalize(key);
  if (n.empty() || chipId.empty()) return false;
  const std::string expect = raw("OPRITOR-PRO:", chipId, 16);
  unsigned diff = 0;  // comparatie in timp constant
  for (size_t i = 0; i < 16; ++i) diff |= static_cast<unsigned>(n[i] ^ expect[i]);
  return diff == 0;
}

}  // namespace opritor

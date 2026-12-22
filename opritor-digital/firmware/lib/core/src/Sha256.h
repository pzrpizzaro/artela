// SHA-256 (FIPS 180-4) si HMAC-SHA256 (RFC 2104) portabile, fara dependinte.
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace opritor {

class Sha256 {
 public:
  static constexpr size_t kDigest = 32;
  static constexpr size_t kBlock = 64;
  Sha256() { reset(); }
  void reset();
  void update(const uint8_t* data, size_t len);
  void update(const std::string& s) { update(reinterpret_cast<const uint8_t*>(s.data()), s.size()); }
  void finish(uint8_t out[kDigest]);

  static void hash(const uint8_t* data, size_t len, uint8_t out[kDigest]);
  static std::string hex(const uint8_t* d, size_t n);

 private:
  void block(const uint8_t* p);
  uint32_t h_[8];
  uint8_t buf_[kBlock];
  size_t bufLen_ = 0;
  uint64_t total_ = 0;
};

void hmacSha256(const uint8_t* key, size_t keyLen, const uint8_t* msg, size_t msgLen,
                uint8_t out[Sha256::kDigest]);

}  // namespace opritor

# Teste native pentru lib/core fara PlatformIO:   make -C firmware/test_native
# Cerinte: g++ (C++17), python3 (pentru verificarea compatibilitatii keygen.py).
CXX      ?= g++
ROOT     := ..
CORE     := $(ROOT)/lib/core/src
TESTS    := $(ROOT)/test/test_core
BUILD    := build
CXXFLAGS ?= -O1 -g
CXXFLAGS += -std=c++17 -Wall -Wextra -Werror -Wshadow -Wconversion -Wno-sign-conversion \
            -DOPRITOR_NATIVE=1 -I$(CORE) -I$(ROOT)/test/support -Ivendor -I$(BUILD)
# Warning-urile stricte (-Wconversion) se aplica doar codului din lib/core;
# testele si bibliotecile terte sunt compilate cu -Wall -Wextra -Werror.
TESTFLAGS := -std=c++17 -Wall -Wextra -Werror -O1 -g -DOPRITOR_NATIVE=1 -I$(CORE) \
            -I$(ROOT)/test/support -Ivendor -I$(BUILD)

CORE_SRC  := $(wildcard $(CORE)/*.cpp)
TEST_SRC  := $(wildcard $(TESTS)/*.cpp)
CORE_OBJ  := $(patsubst $(CORE)/%.cpp,$(BUILD)/core/%.o,$(CORE_SRC))
TEST_OBJ  := $(patsubst $(TESTS)/%.cpp,$(BUILD)/tests/%.o,$(TEST_SRC))
VECTORS   := $(BUILD)/keygen_vectors.h

.PHONY: all test clean protocol_host
all: test protocol_host

$(BUILD)/core/%.o: $(CORE)/%.cpp $(wildcard $(CORE)/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(CXXFLAGS) -isystem vendor -c $< -o $@

$(BUILD)/tests/%.o: $(TESTS)/%.cpp $(wildcard $(CORE)/*.h) $(wildcard $(ROOT)/test/support/*.h) $(VECTORS)
	@mkdir -p $(dir $@)
	$(CXX) $(TESTFLAGS) -isystem vendor -c $< -o $@

# Vectori generati de tools/keygen.py la fiecare rulare (compatibilitate Python <-> C++)
$(VECTORS): $(ROOT)/tools/gen_keygen_vectors.py $(ROOT)/tools/keygen.py
	@mkdir -p $(BUILD)
	python3 $(ROOT)/tools/gen_keygen_vectors.py > $@

$(BUILD)/run_tests: $(CORE_OBJ) $(TEST_OBJ)
	$(CXX) $^ -o $@

# Placa virtuala pentru testele de conformitate app <-> firmware
# (app/src/device/conformance.test.ts): JSON pe stdin/stdout, ceas virtual.
HOST_BIN := $(BUILD)/protocol_host
protocol_host: $(HOST_BIN)
$(BUILD)/host/protocol_host.o: protocol_host.cpp $(wildcard $(CORE)/*.h) $(wildcard $(ROOT)/test/support/*.h)
	@mkdir -p $(dir $@)
	$(CXX) $(TESTFLAGS) -isystem vendor -c $< -o $@
$(HOST_BIN): $(CORE_OBJ) $(BUILD)/host/protocol_host.o
	$(CXX) $^ -o $@

test: $(BUILD)/run_tests
	./$(BUILD)/run_tests

clean:
	rm -rf $(BUILD)

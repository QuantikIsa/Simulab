CC      := gcc
CFLAGS  := -std=c11 -O3 -Wall -Wextra -Werror
LDFLAGS := -lm

SRC     := src/bloch.c
BUILD   := build
BIN     := $(BUILD)/bloch
DATA    := data

WASM_DIR := ../../web/public/wasm/bloch
EMCC     := emcc
EMFLAGS  := -O3 -sMODULARIZE=1 -sEXPORT_NAME="createBlochModule" -sEXPORTED_RUNTIME_METHODS='["ccall","cwrap","HEAPF64"]'

SEED    ?= 42
SHOTS   ?= 10000

.PHONY: all run wasm clean

all: $(BIN)

$(BIN): $(SRC)
	@mkdir -p $(BUILD)
	$(CC) $(CFLAGS) $(SRC) -o $(BIN) $(LDFLAGS)

run: $(BIN)
	@mkdir -p $(DATA)
	./$(BIN) --seed $(SEED) --shots $(SHOTS) --out $(DATA)

wasm: $(SRC)
	@mkdir -p $(WASM_DIR)
	$(EMCC) $(SRC) $(EMFLAGS) -o $(WASM_DIR)/bloch.js

clean:
	rm -rf $(BUILD) $(DATA)

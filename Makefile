SHELL := /usr/bin/env bash
.SHELLFLAGS := -eu -o pipefail -c

PLUGIN_ID := cpa-codex-pace
VERSION ?= 0.1.0
GO ?= go
PYTHON ?= python3
CPA_DIR ?= $(CURDIR)/.cache/CLIProxyAPI
CPA_BIN ?= $(CPA_DIR)/CLIProxyAPI
DIST ?= $(CURDIR)/dist
PACE_SO ?= $(DIST)/linux_amd64/cpa-codex-pace.so

.DEFAULT_GOAL := build
.PHONY: web web-check build build-all build-arm64 release release-artifacts package verify-release \
	test test-race vet bench integration host musl musl-docker clean distclean \
	print-version ci

print-version:
	@printf '%s\n' '$(VERSION)'

# Default local artifact: dist/linux_amd64/cpa-codex-pace.so.
web:
	$(PYTHON) web/build.py

web-check:
	$(PYTHON) web/test_static.py

build: web-check
	VERSION='$(VERSION)' GO='$(GO)' DIST_DIR='$(DIST)' ./scripts/build.sh linux_amd64

build-arm64: web-check
	VERSION='$(VERSION)' GO='$(GO)' DIST_DIR='$(DIST)' ./scripts/build.sh linux_arm64

build-all: build build-arm64

# Reproducible glibc-compatible plugin zips and checksums.txt under dist/.
# Run tests first (`make ci`); release intentionally does not publish or tag.
release:
	$(MAKE) clean
	$(MAKE) release-artifacts

release-artifacts: build-all
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/package.sh
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/verify-release.sh

package:
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/package.sh

verify-release:
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/verify-release.sh

test:
	CGO_ENABLED=1 $(GO) test ./...

test-race:
	CGO_ENABLED=1 $(GO) test -race ./...

vet:
	CGO_ENABLED=1 $(GO) vet ./...

bench:
	CGO_ENABLED=1 $(GO) test -run '^$$' -bench . -benchmem ./...

host:
	@if [[ -x '$(CPA_BIN)' ]]; then \
		echo "using existing CPA binary $(CPA_BIN)"; \
	else \
		VERSION='$(VERSION)' CPA_DIR='$(CPA_DIR)' CPA_BIN='$(CPA_BIN)' GO='$(GO)' ./scripts/build-host.sh; \
	fi

# Requires integration/host.py and a build of the official host at v8.1.40.
integration: build host
	@test -f integration/host.py || { echo 'missing integration/host.py' >&2; exit 2; }
	PYTHONUNBUFFERED=1 PACE_SO='$(PACE_SO)' \
		CPA_BIN='$(CPA_BIN)' $(PYTHON) integration/host.py

# Optional Alpine/musl builds. They are not part of the glibc Store artifacts.
musl:
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/build-musl.sh amd64
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/build-musl.sh arm64

musl-docker:
	VERSION='$(VERSION)' DIST_DIR='$(DIST)' ./scripts/build-musl-docker.sh amd64 arm64

ci: test-race vet integration release-artifacts
	CGO_ENABLED=1 $(GO) test -run '^$$' -bench . -benchmem ./...

clean:
	rm -rf '$(DIST)'

distclean: clean
	rm -rf .cache

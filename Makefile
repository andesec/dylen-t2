SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

PORT ?= 8000
BIND ?= 127.0.0.1
VSIX ?= $(PWD)/dylen-t2.vsix

.PHONY: help serve check package-vscode

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

serve: ## Run local no-cache dev server (PORT=8000 BIND=127.0.0.1)
	@python3 scripts/dev-server.py $(PORT) --bind $(BIND)

check: ## Run zero-dependency static repository verification
	@node scripts/check-repo.mjs

package-vscode: ## Build VS Code extension VSIX (VSIX=/abs/path/dylen-t2.vsix)
	@sh vscode/package.sh "$(VSIX)"

SHELL := /usr/bin/env bash
.DEFAULT_GOAL := help

PORT ?= 8000

.PHONY: help serve pull gp pr

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

serve: ## Run local no-cache dev server (PORT=8000)
	@python3 server.py $(PORT)

pull: ## Pull latest changes for the current branch
	@git pull

gp: ## Stage all changes, commit (m="message" optional), and push
	@set -euo pipefail; \
	MSG="$(m)"; \
	if [ -z "$$MSG" ]; then \
		MSG=$$(git status --porcelain | cut -c4- | awk 'BEGIN { ORS="" } { if (NR > 1) printf ", "; printf "%s", $$0 } END { printf "\n" }'); \
	fi; \
	if [ -z "$$MSG" ]; then \
		echo "No changes to commit."; \
		exit 1; \
	fi; \
	git add -A && git commit -m "$$MSG" && git push

# Create a PR from current branch to the specified branch.
# Requires GitHub CLI (gh) to be installed and authenticated.
# Usage: make pr b=main
#        make pr b=main t="My PR title"
#        make pr b=main merge=1   # auto-merge (squash) after creation
#        make pr b=main c=1       # commit + push first (runs make gp)
pr: ## Create a GitHub PR to branch b=<branch> [t="title"] [merge=1] [c=1]
	@set -euo pipefail; \
	if [ "$(c)" = "1" ]; then \
		echo "Committing and pushing before creating PR..."; \
		$(MAKE) gp; \
	fi; \
	branch="$(b)"; \
	if [ -z "$$branch" ]; then \
		echo "Usage: make pr b=<branch> [t=\"PR title\"] [merge=1] [c=1]"; \
		echo "Example: make pr b=main"; \
		exit 1; \
	fi; \
	current=$$(git rev-parse --abbrev-ref HEAD); \
	if [ "$$current" = "$$branch" ]; then \
		echo "Error: current branch is already '$$branch'"; \
		exit 1; \
	fi; \
	if ! command -v gh &>/dev/null; then \
		echo "Error: GitHub CLI (gh) is not installed. Install it with: brew install gh"; \
		exit 1; \
	fi; \
	echo "Creating PR from '$$current' → '$$branch'..."; \
	title="$(t)"; \
	if [ -n "$$title" ]; then \
		pr_url=$$(gh pr create --base "$$branch" --head "$$current" --title "$$title" --body ""); \
	else \
		echo "Trying --fill (requires unique commits on this branch)..."; \
		pr_url=$$(gh pr create --base "$$branch" --head "$$current" --fill 2>&1) || { \
			echo "--fill failed, using branch name as title..."; \
			fallback_title="$$(echo "$$current" | tr '_/-' '   ' | awk '{for(i=1;i<=NF;i++) $$i=toupper(substr($$i,1,1)) substr($$i,2); print}')"; \
			pr_url=$$(gh pr create --base "$$branch" --head "$$current" --title "$$fallback_title" --body ""); \
		}; \
	fi; \
	echo "$$pr_url"; \
	if [ "$(merge)" = "1" ]; then \
		echo "Checking for conflicts..."; \
		mergeable=$$(gh pr view "$$pr_url" --json mergeable --jq .mergeable 2>/dev/null || echo "UNKNOWN"); \
		if [ "$$mergeable" = "UNKNOWN" ]; then \
			echo "Mergeability still being computed, waiting..."; \
			sleep 3; \
			mergeable=$$(gh pr view "$$pr_url" --json mergeable --jq .mergeable 2>/dev/null || echo "UNKNOWN"); \
		fi; \
		if [ "$$mergeable" = "CONFLICTING" ]; then \
			echo "Conflicts detected — auto-merge skipped. Resolve conflicts manually, then run:"; \
			echo "   gh pr merge --auto --squash $$pr_url"; \
		else \
			echo "No conflicts. Enabling auto-merge (squash)..."; \
			gh pr merge --auto --squash "$$pr_url"; \
		fi; \
	fi

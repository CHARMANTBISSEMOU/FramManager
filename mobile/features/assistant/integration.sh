#!/bin/bash
# Generate a detached QA copy. No switch or update on either source branch.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
target=f0f58f05567639abe2f2ca89fe23c1046276008a
git cat-file -e "$target^{commit}"
work=$(mktemp -d)
git worktree add --detach "$work/check" HEAD
cd "$work/check"
echo "Copie de recette $PWD"
paths=(mobile/features/inventory/{Inventory.js,VetProductFields.js,model.cjs,categories.cjs} mobile/features/reports/Reports.js)
exclude=()
for name in "${paths[@]}"; do exclude+=(":(exclude)$name"); done
git diff --binary 1a0133d "$target" -- . "${exclude[@]}" | git apply --3way
git restore --source="$target" --worktree -- "${paths[@]}"
git apply --unidiff-zero mobile/features/assistant/integration-f0f58f0.patch
sed -i 's/"Catégorie").value, "Non classé"/"Catégorie (facultative)").value, "Sans catégorie"/' mobile/features/assistant/screens.smoke.cjs
cd mobile
node --test features/*/*.test.cjs
node features/assistant/screens.smoke.cjs

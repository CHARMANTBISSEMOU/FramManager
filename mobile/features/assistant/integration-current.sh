#!/bin/bash
# Recette locale uniquement, aucune publication / modification de branche.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
target=f6b5a49efc4d7c514b1ca4298c4d50d1f42fe2de
git cat-file -e "$target^{commit}"
work=$(mktemp -d)
git worktree add --detach "$work/check" HEAD
cd "$work/check"
echo "Copie de recette $PWD"
paths=(mobile/features/inventory/Inventory.js mobile/features/inventory/VetProductFields.js mobile/features/inventory/model.cjs mobile/features/reports/Reports.js qa/ui-smoke/walkthrough.cjs)
if ! git -c user.name="FramManager QA" -c user.email="frammanager@users.noreply.github.com" merge --no-commit --no-ff "$target"; then
 expected=$(printf '%s\n' "${paths[@]}" | sort)
 actual=$(git diff --name-only --diff-filter=U | sort)
 test "$actual" = "$expected" || { echo "Conflits différents, résolution manuelle nécessaire"; exit 1; }
 git checkout --theirs -- "${paths[@]}"
 git apply --check --unidiff-zero mobile/features/assistant/integration-mobile-v2-f6b5a49.patch
 git apply --unidiff-zero mobile/features/assistant/integration-mobile-v2-f6b5a49.patch
 git add -- "${paths[@]}"
fi
sed -i 's/"Catégorie").value, "Non classé"/"Catégorie (facultative)").value, "Sans catégorie"/' mobile/features/assistant/screens.smoke.cjs
node --test $(find mobile -name '*.test.cjs' -not -path '*/node_modules/*')
npm ci --prefix qa/ui-smoke --cache "$work/npm-cache" --no-audit --no-fund
NODE_PATH="$PWD/qa/ui-smoke/node_modules" node mobile/features/assistant/screens.smoke.cjs
npm test --prefix qa/ui-smoke
FRAM_TEST_WIDTH=900 FRAM_TEST_HEIGHT=1200 npm test --prefix qa/ui-smoke

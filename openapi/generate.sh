#!/bin/bash
# Generate OpenAPI spec from FastAPI and TypeScript types

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

cd "$PROJECT_ROOT"

# 1. Generate OpenAPI spec from FastAPI
source venv/bin/activate
python -c "
from apps.workbench.backend.app import create_app
import json
app = create_app()
openapi = app.openapi()
# FastAPI generates OpenAPI 3.1.0, convert to 3.0.0 for openapi-diff compatibility
openapi['openapi'] = '3.0.0'
with open('openapi/workbench.json', 'w', encoding='utf-8') as f:
    json.dump(openapi, f, indent=2, ensure_ascii=False)
print(f'OpenAPI 导出完成：openapi/workbench.json')
print(f'路径数：{len(openapi.get(\"paths\", {}))}')
print(f'Schema 数：{len(openapi.get(\"components\", {}).get(\"schemas\", {}))}')
"

# 2. Generate TypeScript types from OpenAPI
npx openapi-typescript openapi/workbench.json -o apps/workbench/frontend/src/types/openapi-generated.d.ts
echo "TypeScript 类型生成完成：apps/workbench/frontend/src/types/openapi-generated.d.ts"
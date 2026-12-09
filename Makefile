.PHONY: install local build test lint generated examples benchmarks check docs serve figures data version

install:
	cd js && npm ci && npm run build
	python -m pip install -e "./python[dev,docs,notebook]"

local:
	uv tool install --force --editable "./python[save]"

build:
	cd js && npm run schema && npm run build

test:
	cd js && npm run coverage
	python -m pytest python/tests --cov=tracegram --cov-report=term:skip-covered --cov-fail-under=96

lint:
	cd js && npm run typecheck && npm run lint
	ruff check python examples .github
	ruff format --check python examples .github
	pyright -p python
	python .github/version.py --check

generated: build
	git diff --exit-code -- grammar/view.schema.json python/src/tracegram/static docs/javascripts

examples:
	cd examples/explorer && npm ci && npm run build
	cd examples/node && npm ci && npm run typecheck && (npx tsx report.ts ../../docs/assets/tau-bench.jsonl mapping.json "$$(mktemp -d)" > /dev/null; test $$? -le 1)
	cd examples/benchmarks && npm ci && npm run typecheck

benchmarks:
	cd examples/benchmarks && npm ci && npx tsx scale.ts
	python examples/benchmarks/agreement.py

check: lint test generated examples

docs:
	zensical build --clean --strict

serve:
	zensical serve

figures:
	python examples/figures.py

data:
	python examples/data/tau_bench.py
	python examples/data/claude_code.py
	python examples/data/magentic_one.py
	python examples/data/swe_agent.py
	python examples/data/mast.py

version:
	python .github/version.py $(VERSION)

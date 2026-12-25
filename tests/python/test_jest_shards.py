"""Keep full Jest discovery and newer visual workflow behavior."""
from pathlib import Path
import subprocess
import yaml

ROOT = Path(__file__).resolve().parents[2]


def test_jest_workflow_runs_full_partition():
    jobs = yaml.safe_load((ROOT / '.github/workflows/ci.yml').read_text(encoding='utf-8'))['jobs']
    js = jobs['javascript']
    assert js['strategy'] == {'fail-fast': False, 'matrix': {'shard': [1, 2]}}
    assert 'needs' not in js  # shards build alongside the build job (#500)
    steps = {step['name']: step for step in js['steps']}
    guard = steps['Check Jest shard coverage']
    assert guard['if'] == 'matrix.shard == 1'
    assert 'node scripts/ci/check-jest-shards.cjs ${{ strategy.job-total }}' in guard['run']
    assert steps['Run Jest shard']['run'] == 'npm test -- --config scripts/ci/jest.config.cjs --shard=${{ matrix.shard }}/${{ strategy.job-total }} --maxWorkers=3'
    for name in ['Validate capabilities registry (schema + live HF resolution)', 'Check public claim boundaries', 'Audit built-page SEO metadata']:
        assert steps[name]['if'] == 'matrix.shard == 1'
    assert jobs['python']['steps'][-1]['run'] == 'uv run pytest tests/python tests/docs'


def test_shard_guard_regressions():
    subprocess.run(['node', '--test', 'scripts/ci/check-jest-shards.test.cjs'], cwd=ROOT, check=True, timeout=30)

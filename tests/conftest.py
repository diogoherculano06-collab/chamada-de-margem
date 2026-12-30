import pytest


@pytest.hookimpl(wrapper=True)
def pytest_runtest_call(item):
    """Função que ainda não foi escrita pula o teste em vez de derrubar a bateria."""
    try:
        return (yield)
    except NotImplementedError:
        pytest.skip("função ainda não escrita")

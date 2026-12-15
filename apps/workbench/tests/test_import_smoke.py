"""模块导入冒烟测试：确保后端与 adapter 所有模块均可正常导入。"""

import importlib
import pkgutil

import pytest

PACKAGES = ("apps.workbench.backend", "apps.capability_adapter")


def _iter_module_names(package_name: str) -> list[str]:
    package = importlib.import_module(package_name)
    names = []
    for module_info in pkgutil.walk_packages(package.__path__, package_name + "."):
        if ".tests" in module_info.name or module_info.name.endswith(".tests"):
            continue
        names.append(module_info.name)
    return names


MODULE_NAMES = sorted(name for package in PACKAGES for name in _iter_module_names(package))


@pytest.mark.parametrize("module_name", MODULE_NAMES)
def test_module_imports_cleanly(module_name: str) -> None:
    importlib.import_module(module_name)

"""Retired 0.3.0 resource overlay. Build a complete Windows release instead."""

import sys

GUIDANCE = (
    "The legacy Windows refresh cannot update the native launcher or install all "
    "current Hospital services. No archive was changed. From oyudent_clinic, run "
    "flutter build web --no-pub --no-web-resources-cdn --no-web-content-hash, "
    "then run tool/package_integrated.ps1 with the WebView2 -Libraries and Python "
    "3.12 -Runtime paths. Use a fresh -Root for repeated builds."
)


def package(base, output):
    raise RuntimeError(GUIDANCE)


if __name__ == '__main__':
    sys.exit(GUIDANCE)

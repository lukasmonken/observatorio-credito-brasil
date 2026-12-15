"""Atualiza o cenário de juros reais baseado nas projeções do Focus."""

from datetime import datetime
from pathlib import Path
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.focus import collect, publish
from observatorio.focus_client import ServiceUnavailable


def main() -> int:
    try:
        data = collect(datetime.now(ZoneInfo("America/Sao_Paulo")).date())
    except ServiceUnavailable as exc:
        print(f"Focus indisponível · {exc}", file=sys.stderr)
        return 75  # EX_TEMPFAIL. Somente falhas de serviço admitem uma nova coleta.
    changed = publish(ROOT, data)
    print("Focus ·", "Atualizado" if changed else "Sem alterações",
          "·", len(data["rows"]), "meses até", data["rows"][-1]["survey_date"])
    return 0


if __name__ == "__main__":
    sys.exit(main())

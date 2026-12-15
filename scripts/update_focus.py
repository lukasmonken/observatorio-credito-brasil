"""Atualiza o cenário de juros reais baseado nas projeções do Focus."""

from datetime import datetime
from pathlib import Path
import sys
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio.focus import collect, publish


def main():
    data = collect(datetime.now(ZoneInfo("America/Sao_Paulo")).date())
    changed = publish(ROOT, data)
    print("Focus ·", "Atualizado" if changed else "Sem alterações",
          "·", len(data["rows"]), "meses até", data["rows"][-1]["survey_date"])


if __name__ == "__main__":
    main()

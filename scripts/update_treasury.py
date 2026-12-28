"""Atualiza as contas do Governo Central sem alterar o snapshot do Banco Central."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from observatorio import public_accounts, treasury


def main():
    content, *origin = treasury.fetch()
    data = treasury.build(content, *origin)
    rows = data["rows"]
    status = "Atualizado" if treasury.publish(ROOT, data) else "Sem alterações"
    print(f"RTN · {status} · {len(rows)} meses · {rows[0]['date']} a {rows[-1]['date']}")
    # Um problema só no detalhamento não segura a tabela resumida.
    try:
        detail = public_accounts.build(content, data)
        status = "Atualizado" if public_accounts.publish(ROOT, detail) else "Sem alterações"
    except (ValueError, KeyError, TypeError) as error:
        print(f"Contas detalhadas · Coleta preservada: {error}", file=sys.stderr)
        return 1
    print(f"Contas detalhadas · {status} · {len(detail['accounts'])} contas")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

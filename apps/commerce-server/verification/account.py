"""DBA only. Operates on one existing tenant, never creates platform credentials."""
import argparse
import getpass
import re
import subprocess
import sys

import bcrypt


def change(action, tenant, user, password=None):
    if not all(re.fullmatch(r"[A-Za-z0-9_.@-]{1,100}", x) for x in (tenant, user)):
        raise ValueError("Invalid account or tenant ID")
    if action in ("create", "rotate"):
        raw = (password or "").encode()
        if not 14 <= len(raw) <= 72 or b"\0" in raw:
            raise ValueError("Use 14 to 72 UTF-8 bytes without NUL")
        digest = bcrypt.hashpw(raw, bcrypt.gensalt(rounds=12)).decode()
    if action == "create":
        sql = """insert into account(id,password_hash) values (:'uid',:'hash');
                 insert into tenant_member values (:'tid',:'uid',false);"""
    else:
        update = {"rotate": "password_hash=:'hash'", "suspend": "active=false",
                  "enable": "active=true"}[action]
        # Account is global. Refuse to change shared users or platform identities.
        sql = f"""lock table tenant_member in share mode;
            select 1 / (count(*)=1 and bool_and(tenant_id=:'tid' and not platform))::int
            from tenant_member where user_id=:'uid';
            update account set {update} where id=:'uid';"""
    script = f"\\set tid {tenant}\n\\set uid {user}\n"
    if action in ("create", "rotate"):
        script += f"\\set hash '{digest}'\n"
    result = subprocess.run(
        ["docker", "compose", "exec", "-T", "db", "psql", "-Xq", "-U", "postgres",
         "-d", "xury_commerce", "-v", "ON_ERROR_STOP=1"],
        input=script + "begin; set local lock_timeout='3s';\n" + sql + "\ncommit;\n",
        text=True, capture_output=True)
    if result.returncode != 0:
        detail = (result.stderr or "").strip()
        raise subprocess.CalledProcessError(result.returncode, result.args, output=result.stdout, stderr=detail)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["create","rotate","suspend","enable"])
    parser.add_argument("tenant")
    parser.add_argument("user")
    args = parser.parse_args()
    pw = None
    if args.action in ("create","rotate"):
        if not sys.stdin.isatty():
            sys.exit("Interactive terminal required")
        pw = getpass.getpass("New password: ")
        if pw != getpass.getpass("Confirm password: "):
            sys.exit("Password mismatch")
    try:
        change(args.action, args.tenant, args.user, pw)
    except subprocess.CalledProcessError as exc:
        msg = "Operation rejected. Check database availability, membership and last admin."
        if exc.stderr:
            msg = f"{msg} ({exc.stderr.splitlines()[-1]})"
        sys.exit(msg)
    print("OK", args.action, args.tenant, args.user)

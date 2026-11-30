"""Explicit new practice-user bootstrap. Data execution stays in the ordinary-user wrapper."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from sqlcl import Refused, private_values, credential_paths


def target(config):
    if not isinstance(config, dict):
        raise Refused('Use a scenario configuration object.')
    user = config.get('username', '')
    if not re.fullmatch(r'[A-Z][A-Z0-9_]{2,29}', user) or user in {'ADMIN', 'SYS', 'SYSTEM', 'PUBLIC'}:
        raise Refused('Specify a dedicated ordinary target username, not an administrator.')
    alias = config.get('tnsAlias', '')
    if not re.fullmatch(r'[A-Za-z0-9_.-]+', alias) or not Path(config.get('walletPath', '')).is_absolute():
        raise Refused('Use an absolute wallet path and a valid TNS alias.')
    return user, alias


def account_sql(user, password):
    # USER is validated above; double quotes/control characters in secrets are rejected by private_values.
    quoted = password.replace("'", "''")
    return ("declare n number;\nbegin\n"
            " if user <> 'ADMIN' or sys_context('USERENV','CURRENT_SCHEMA') <> 'ADMIN' then\n"
            "  raise_application_error(-20001, 'Bootstrap requires ADMIN in its own schema');\n end if;\n"
            f" select count(*) into n from all_users where username='{user}';\n"
            " if n <> 0 then raise_application_error(-20002, 'Target already exists; no changes made'); end if;\n"
            f" execute immediate 'CREATE USER \"{user}\" IDENTIFIED BY \"{quoted}\" DEFAULT TABLESPACE DATA QUOTA 100M ON DATA';\n"
            f" execute immediate 'GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE TO \"{user}\"';\nend;\n/\n"
            f"select username, account_status from dba_users where username='{user}';\n"
            f"select privilege from dba_sys_privs where grantee='{user}' order by privilege;\n"
            f"select tablespace_name, max_bytes from dba_ts_quotas where username='{user}';\n")


def run(config_path, apply=False):
    config = json.loads(Path(config_path).read_text(encoding='utf-8'))
    user, alias = target(config)
    if not apply:
        print('-- Preview only. New account + DATA 100M + CREATE SESSION/CREATE TABLE/CREATE SEQUENCE (identity columns of app history/result tables). Existing users stop execution.')
        print(account_sql(user, '<PASSWORD_FROM_PRIVATE_SCENARIO_FILE>'))
        return 0
    admin_file, owner_file = credential_paths(config)
    admin = private_values(admin_file)
    owner = private_values(owner_file)
    if admin['USERNAME'] != 'ADMIN':
        raise Refused('scenario-admin.env: USERNAME must be ADMIN. File contents were not displayed; no database connection was attempted.')
    if owner['USERNAME'] != user:
        raise Refused('scenario.env: USERNAME does not match config.username. Review the ordinary-user file locally; no database connection was attempted.')
    wallet = Path(config['walletPath']).resolve()
    if any(v['TNS_ALIAS'] != alias or not Path(v['WALLET_PATH']).is_absolute()
           or Path(v['WALLET_PATH']).resolve() != wallet for v in (admin, owner)):
        raise Refused('Both private files must match the selected wallet and TNS alias.')
    prefix = config.get('prefix', '')
    repo = Path(__file__).resolve().parents[2]
    if not re.fullmatch(r'[A-Z][A-Z0-9_]{0,14}_', prefix):
        raise Refused('Invalid practice table prefix.')
    output = Path(config.get('outputDirectory', '')).resolve()
    if output != (repo / 'scenario-results' / prefix).resolve():
        raise Refused('Use the configured scenario-results directory from the repository root.')
    preamble = ("set echo off\nset define off\nset verify off\nset encoding UTF-8\n"
                "whenever oserror exit failure rollback\nwhenever sqlerror exit failure rollback\n"
                f"connect ADMIN/\"{admin['PASSWORD']}\"@{alias}\n")
    env = os.environ.copy()
    env['TNS_ADMIN'] = str(wallet)
    env.pop('SQLPATH', None)
    env.pop('ORACLE_PATH', None)
    with tempfile.TemporaryDirectory(prefix='scenario-bootstrap-') as working:
        result = subprocess.run(['sql', '-S', '-L', '-R', '3', '/nolog'],
                                input=preamble + account_sql(user, owner['PASSWORD']) + '\nexit\n',
                                text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                cwd=working, env=env, check=False, timeout=120)
    sanitized = result.stdout
    for values in (admin, owner):
        for secret in {values['PASSWORD'], values['PASSWORD'].replace("'", "''")}:
            sanitized = sanitized.replace(secret, '[REDACTED]')
    sanitized = re.sub(r'(?im)^.*\bconnect\s+.*$', '[connection omitted]', sanitized)
    output.mkdir(parents=True, exist_ok=True)
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC | os.O_NOFOLLOW
    with os.fdopen(os.open(output / 'bootstrap-output.log', flags, 0o600), 'w', encoding='utf-8') as log:
        log.write(sanitized)
    sys.stdout.write(sanitized)
    return result.returncode or (1 if re.search(r'(?m)^\s*(?:ORA-|SP2-|Error starting at line)', sanitized) else 0)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('config')
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    try:
        return run(args.config, args.apply)
    except Refused as error:
        print(str(error), file=sys.stderr)
    except subprocess.TimeoutExpired:
        print('Bootstrap response timed out. Inspect the actual target account before retrying; partial DDL may remain.', file=sys.stderr)
    except (OSError, ValueError, TypeError):
        print('Bootstrap could not complete. Check private files, paths and SQLcl; never retry existing accounts blindly.', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())

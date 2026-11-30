"""Create connection-scoped private inputs. Never connect or print passwords."""
import argparse
import json
import os
from pathlib import Path
import secrets
import stat
import sys
from sqlcl import Refused, credential_paths, private_values


def private_directory(directory):
    base = Path.home() / '.dbcompanion'
    for path in (base, base / 'scenarios', directory):
        path.mkdir(mode=0o700, exist_ok=True)
        info = path.lstat()
        if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid()
                or stat.S_IMODE(info.st_mode) != 0o700):
            raise Refused('Private directory must be owned by you, mode 700 and not a symlink.')


def create_file(path, values):
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        return False
    with os.fdopen(fd, 'w', encoding='utf-8') as file:
        file.write(''.join(k + '=' + values[k] + '\n' for k in ('USERNAME', 'PASSWORD', 'WALLET_PATH', 'TNS_ALIAS')))
    return True


def run(config_path, new_account=False, reuse_admin=False):
    config = json.loads(Path(config_path).read_text(encoding='utf-8'))
    if not isinstance(config, dict) or config.get('version') != 1:
        raise Refused('Use a version 1 scenario configuration object.')
    admin_file, owner_file = credential_paths(config)
    private_directory(owner_file.parent)
    common = {'WALLET_PATH': str(Path(config['walletPath']).resolve()), 'TNS_ALIAS': config['tnsAlias']}
    # Never read the old ordinary-user file: it may belong to a different exercise.
    admin = {**common, 'USERNAME': 'ADMIN', 'PASSWORD': ''}
    if reuse_admin and not admin_file.exists() and not admin_file.is_symlink():
        source = private_values(Path.home() / '.dbcompanion' / 'scenario-admin.env')
        if (source['USERNAME'] != 'ADMIN' or source['TNS_ALIAS'] != common['TNS_ALIAS']
                or not Path(source['WALLET_PATH']).is_absolute()
                or Path(source['WALLET_PATH']).resolve() != Path(common['WALLET_PATH'])):
            raise Refused('Existing ADMIN input targets a different connection; originals were preserved.')
        admin = source
    admin_created = create_file(admin_file, admin)
    owner_created = create_file(owner_file, {**common, 'USERNAME': config['username'],
                               'PASSWORD': 'AaZz29_' + secrets.token_urlsafe(24) if new_account else ''})
    report = {'adminFile': str(admin_file), 'ownerFile': str(owner_file),
              'adminCreated': admin_created, 'ownerCreated': owner_created,
              'newOwnerPasswordGenerated': owner_created and new_account,
              'adminPasswordEntryRequired': admin_created and not bool(admin['PASSWORD']),
              'ownerPasswordEntryRequired': owner_created and not new_account,
              'existingFilesPreserved': True, 'databaseConnections': 0}
    print(json.dumps(report))
    return report


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('config')
    parser.add_argument('--new-account', action='store_true', help='Generate a local password for a NEW account only')
    parser.add_argument('--reuse-admin', action='store_true', help='Copy the reviewed legacy ADMIN input only when the connection matches')
    args = parser.parse_args()
    try:
        run(args.config, args.new_account, args.reuse_admin)
        return 0
    except Refused as error:
        print(str(error), file=sys.stderr)
    except (OSError, ValueError, TypeError):
        print('Could not prepare private inputs; check directory permissions and configuration. Existing files were not overwritten.', file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())

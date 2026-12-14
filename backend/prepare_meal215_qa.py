"""Run manually from the backend folder, using its existing virtual environment."""
import argparse
import json
import os
import secrets
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from app.core.security import hash_password
from app.db.models.user import AccountStatus, User, UserRole
from serve_meal215_qa import require_test_database_url, verified_test_db


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    if output.exists():
        raise SystemExit('Output exists. Reuse the existing qa-admin.json or choose a new filename.')
    require_test_database_url()
    output.parent.mkdir(parents=True, exist_ok=True)
    password = 'QaAdmin-' + secrets.token_urlsafe(32) + '!'
    email = 'qa.meal215.admin.' + uuid4().hex + '@example.com'
    with contextmanager(verified_test_db)() as db:
        user = User(first_name='QA', last_name='Admin', email=email,
                    password_hash=hash_password(password), role=UserRole.admin,
                    account_status=AccountStatus.active)
        db.add(user)
        db.flush()
        # Create a NEW test account only; never promote an existing account.
        descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        try:
            with os.fdopen(descriptor, 'w', encoding='utf-8') as handle:
                json.dump({'email': email, 'password': password}, handle, indent=2)
            db.commit()
        except BaseException:
            output.unlink(missing_ok=True)
            raise
    print('Created a dedicated QA admin in meal_connect_test.')
    print('Saved private Selenium configuration:', output)
    print('Do not commit or attach qa-admin.json to a report.')


if __name__ == '__main__':
    main()

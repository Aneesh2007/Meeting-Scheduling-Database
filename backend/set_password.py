"""Set an account's password from the command line. Signs that account out everywhere.

    python set_password.py someone@example.com
    python set_password.py --demo              (all demo accounts)
"""
import sys
from getpass import getpass

from app.database import pool
from app.services import auth, users

DEMO_EMAILS = ["maya@example.com", "alex@example.com", "jordan@example.com", "priya@example.com"]


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    emails = DEMO_EMAILS if sys.argv[1] == "--demo" else [sys.argv[1]]

    password = getpass("New password (at least 8 characters, hidden as you type): ")
    if not 8 <= len(password) <= 128:
        print("Use 8 to 128 characters.")
        return 1
    if password != getpass("Repeat it: "):
        print("The passwords don't match.")
        return 1

    missing = False
    pool.open()
    try:
        for email in emails:
            user = users.get_user_by_email(email)
            if user is None:
                print(f"No account for {email}.")
                missing = True
                continue
            auth.set_password(user["user_id"], password)
            print(f"Password set for {email}.")
    finally:
        pool.close()
    return int(missing)


if __name__ == "__main__":
    sys.exit(main())

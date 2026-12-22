"""Create the schema. Safe to run again. Add --demo to load sample users and meetings."""
import sys

from app.database import pool
from app.services.schema import init_db, load_demo_data


def main() -> None:
    pool.open()
    try:
        init_db()
        print("Schema ready.")
        if "--demo" in sys.argv[1:]:
            load_demo_data()
            print("Demo data ready.")
    finally:
        pool.close()


if __name__ == "__main__":
    main()

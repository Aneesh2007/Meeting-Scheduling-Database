import os
from dotenv import load_dotenv

load_dotenv()

class Settings:
    DB_HOST: str = os.getenv("DB_HOST", "localhost")
    DB_PORT: int = int(os.getenv("DB_PORT", "5432"))
    DB_NAME: str = os.getenv("DB_NAME", "meetingwise")
    DB_USER: str = os.getenv("DB_USER", "meetingwise")
    DB_PASSWORD: str = os.getenv("DB_PASSWORD", "meetingwise")

    @property
    def DATABASE_URL(self) -> str:
        # A full connection string (hosted Postgres) wins over the DB_* parts.
        if url := os.getenv("DATABASE_URL"):
            return url

        from urllib.parse import quote

        user = quote(self.DB_USER, safe="")
        password = quote(self.DB_PASSWORD, safe="")
        return (
            f"postgresql://{user}:{password}"
            f"@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
        )

settings = Settings()

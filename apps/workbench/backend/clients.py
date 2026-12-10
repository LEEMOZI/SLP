import sqlite3
import uuid
from pathlib import Path

from pydantic import BaseModel, Field, field_validator

from .cases import utc_now
from .db import connect as db_connect


def _normalize(value):
    if isinstance(value, str):
        return " ".join(value.split())
    return value


class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    notes: str = Field(default="", max_length=2000)

    @field_validator("name", "notes", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)


class Client(BaseModel):
    id: str
    name: str
    notes: str
    created_at: str
    updated_at: str
    case_count: int = 0
    consultation_count: int = 0


class ClientList(BaseModel):
    items: list[Client]
    total: int


class ContactCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    role: str = Field(default="", max_length=80)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=160)
    notes: str = Field(default="", max_length=2000)

    @field_validator("name", "role", "phone", "email", "notes", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)


class Contact(BaseModel):
    id: str
    client_id: str | None = None
    name: str
    role: str
    phone: str
    email: str
    notes: str
    created_at: str
    updated_at: str


class ContactList(BaseModel):
    items: list[Contact]
    total: int


class ClientConflictError(Exception):
    pass


class ClientNotFoundError(Exception):
    pass


class ClientRepository:
    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)

    def connect(self):
        return db_connect(self.db_path, timeout=5)

    @staticmethod
    def to_client(row: sqlite3.Row) -> Client:
        return Client(**dict(row))

    @staticmethod
    def to_contact(row: sqlite3.Row) -> Contact:
        return Contact(**dict(row))

    def create_client(self, payload: ClientCreate) -> Client:
        client_id = str(uuid.uuid4())
        now = utc_now()
        try:
            with self.connect() as connection:
                connection.execute(
                    """
                    INSERT INTO clients (id, name, normalized_name, notes, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        client_id,
                        payload.name,
                        payload.name.casefold(),
                        payload.notes,
                        now,
                        now,
                    ),
                )
                row = connection.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        except sqlite3.IntegrityError as error:
            raise ClientConflictError(payload.name) from error
        return self.to_client(row)

    def list_clients(self) -> list[Client]:
        with self.connect() as connection:
            rows = connection.execute("SELECT * FROM clients ORDER BY updated_at DESC, created_at DESC").fetchall()
        return [self.to_client(row) for row in rows]

    def get_client(self, client_id: str) -> Client | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        return self.to_client(row) if row else None

    def create_contact(self, client_id: str, payload: ContactCreate) -> Contact:
        if self.get_client(client_id) is None:
            raise ClientNotFoundError(client_id)
        contact_id = str(uuid.uuid4())
        now = utc_now()
        with self.connect() as connection:
            connection.execute(
                """
                INSERT INTO contacts
                    (id, client_id, name, role, phone, email, notes, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    contact_id,
                    client_id,
                    payload.name,
                    payload.role,
                    payload.phone,
                    payload.email,
                    payload.notes,
                    now,
                    now,
                ),
            )
            row = connection.execute("SELECT * FROM contacts WHERE id = ?", (contact_id,)).fetchone()
        return self.to_contact(row)

    def list_contacts(self, client_id: str) -> list[Contact]:
        if self.get_client(client_id) is None:
            raise ClientNotFoundError(client_id)
        with self.connect() as connection:
            rows = connection.execute(
                "SELECT * FROM contacts WHERE client_id = ? ORDER BY created_at, id",
                (client_id,),
            ).fetchall()
        return [self.to_contact(row) for row in rows]

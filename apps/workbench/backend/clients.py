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


CLIENT_CATEGORIES = {
    "WORK_CLIENT": "工作客户",
    "COURT": "人民法院",
    "ARBITRATION_INSTITUTION": "仲裁机构",
    "GOVERNMENT": "政府机构",
    "SOCIAL_ORGANIZATION": "社会组织",
    "OPPOSING_PARTY": "对方当事人",
    "OTHER": "其他主体",
}
DEFAULT_CLIENT_CATEGORY = "WORK_CLIENT"

CLIENT_ENTITY_TYPES = {
    "PERSON": "自然人",
    "ORGANIZATION": "机构",
}
DEFAULT_ENTITY_TYPE = "ORGANIZATION"


def normalize_category(value):
    text = _normalize(value) or DEFAULT_CLIENT_CATEGORY
    if text not in CLIENT_CATEGORIES:
        raise ValueError("无效的客户分类")
    return text


def normalize_entity_type(value):
    text = _normalize(value) or DEFAULT_ENTITY_TYPE
    if text not in CLIENT_ENTITY_TYPES:
        raise ValueError("无效的主体类型")
    return text


TEXT_FIELDS = (
    "name",
    "notes",
    "id_number",
    "employer",
    "legal_code",
    "registered_address",
    "contact_person",
    "address",
    "phone",
    "email",
)


class ClientCreate(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    notes: str = Field(default="", max_length=2000)
    category: str = Field(default=DEFAULT_CLIENT_CATEGORY, max_length=40)
    entity_type: str = Field(default=DEFAULT_ENTITY_TYPE, max_length=20)
    id_number: str = Field(default="", max_length=40)
    employer: str = Field(default="", max_length=160)
    legal_code: str = Field(default="", max_length=40)
    registered_address: str = Field(default="", max_length=300)
    contact_person: str = Field(default="", max_length=80)
    address: str = Field(default="", max_length=300)
    phone: str = Field(default="", max_length=40)
    email: str = Field(default="", max_length=160)

    @field_validator(*TEXT_FIELDS, mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value)

    @field_validator("category", mode="before")
    @classmethod
    def normalize_category_value(cls, value):
        return normalize_category(value)

    @field_validator("entity_type", mode="before")
    @classmethod
    def normalize_entity_type_value(cls, value):
        return normalize_entity_type(value)


class ClientUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)
    category: str | None = Field(default=None, max_length=40)
    entity_type: str | None = Field(default=None, max_length=20)
    id_number: str | None = Field(default=None, max_length=40)
    employer: str | None = Field(default=None, max_length=160)
    legal_code: str | None = Field(default=None, max_length=40)
    registered_address: str | None = Field(default=None, max_length=300)
    contact_person: str | None = Field(default=None, max_length=80)
    address: str | None = Field(default=None, max_length=300)
    phone: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=160)

    @field_validator(*TEXT_FIELDS, mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value) if value is not None else value

    @field_validator("category", mode="before")
    @classmethod
    def normalize_category_value(cls, value):
        return normalize_category(value) if value is not None else value

    @field_validator("entity_type", mode="before")
    @classmethod
    def normalize_entity_type_value(cls, value):
        return normalize_entity_type(value) if value is not None else value


class Client(BaseModel):
    id: str
    name: str
    notes: str
    category: str = DEFAULT_CLIENT_CATEGORY
    entity_type: str = DEFAULT_ENTITY_TYPE
    id_number: str = ""
    employer: str = ""
    legal_code: str = ""
    registered_address: str = ""
    contact_person: str = ""
    address: str = ""
    phone: str = ""
    email: str = ""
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


class ContactUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    role: str | None = Field(default=None, max_length=80)
    phone: str | None = Field(default=None, max_length=40)
    email: str | None = Field(default=None, max_length=160)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("name", "role", "phone", "email", "notes", mode="before")
    @classmethod
    def normalize_text(cls, value):
        return _normalize(value) if value is not None else value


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


class ContactNotFoundError(Exception):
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
                    INSERT INTO clients (
                        id, name, normalized_name, notes, category, entity_type,
                        id_number, employer, legal_code, registered_address,
                        contact_person, address, phone, email, created_at, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        client_id,
                        payload.name,
                        payload.name.casefold(),
                        payload.notes,
                        payload.category,
                        payload.entity_type,
                        payload.id_number,
                        payload.employer,
                        payload.legal_code,
                        payload.registered_address,
                        payload.contact_person,
                        payload.address,
                        payload.phone,
                        payload.email,
                        now,
                        now,
                    ),
                )
                row = connection.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        except sqlite3.IntegrityError as error:
            raise ClientConflictError(payload.name) from error
        return self.to_client(row)

    def list_clients(self, category: str | None = None) -> list[Client]:
        with self.connect() as connection:
            if category:
                rows = connection.execute(
                    "SELECT * FROM clients WHERE category = ? ORDER BY updated_at DESC, created_at DESC",
                    (category,),
                ).fetchall()
            else:
                rows = connection.execute("SELECT * FROM clients ORDER BY updated_at DESC, created_at DESC").fetchall()
        return [self.to_client(row) for row in rows]

    def get_client(self, client_id: str) -> Client | None:
        with self.connect() as connection:
            row = connection.execute("SELECT * FROM clients WHERE id = ?", (client_id,)).fetchone()
        return self.to_client(row) if row else None

    def update_client(self, client_id: str, payload: ClientUpdate) -> Client:
        current = self.get_client(client_id)
        if current is None:
            raise ClientNotFoundError(client_id)

        def value(field: str) -> str:
            incoming = getattr(payload, field)
            return incoming if incoming is not None else getattr(current, field)

        name = value("name")
        try:
            with self.connect() as connection:
                connection.execute(
                    """
                    UPDATE clients
                    SET name = ?, normalized_name = ?, notes = ?, category = ?,
                        entity_type = ?, id_number = ?, employer = ?, legal_code = ?,
                        registered_address = ?, contact_person = ?, address = ?,
                        phone = ?, email = ?, updated_at = ?
                    WHERE id = ?
                    """,
                    (
                        name,
                        name.casefold(),
                        value("notes"),
                        value("category"),
                        value("entity_type"),
                        value("id_number"),
                        value("employer"),
                        value("legal_code"),
                        value("registered_address"),
                        value("contact_person"),
                        value("address"),
                        value("phone"),
                        value("email"),
                        utc_now(),
                        client_id,
                    ),
                )
        except sqlite3.IntegrityError as error:
            raise ClientConflictError(name) from error
        return self.get_client(client_id)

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

    def update_contact(self, client_id: str, contact_id: str, payload: ContactUpdate) -> Contact:
        if self.get_client(client_id) is None:
            raise ClientNotFoundError(client_id)
        with self.connect() as connection:
            current = connection.execute(
                "SELECT * FROM contacts WHERE id = ? AND client_id = ?",
                (contact_id, client_id),
            ).fetchone()
            if current is None:
                raise ContactNotFoundError(contact_id)

            def value(field: str) -> str:
                incoming = getattr(payload, field)
                return incoming if incoming is not None else current[field]

            connection.execute(
                """
                UPDATE contacts
                SET name = ?, role = ?, phone = ?, email = ?, notes = ?, updated_at = ?
                WHERE id = ? AND client_id = ?
                """,
                (
                    value("name"),
                    value("role"),
                    value("phone"),
                    value("email"),
                    value("notes"),
                    utc_now(),
                    contact_id,
                    client_id,
                ),
            )
            row = connection.execute("SELECT * FROM contacts WHERE id = ?", (contact_id,)).fetchone()
        return self.to_contact(row)

    def delete_contact(self, client_id: str, contact_id: str) -> None:
        if self.get_client(client_id) is None:
            raise ClientNotFoundError(client_id)
        with self.connect() as connection:
            result = connection.execute(
                "DELETE FROM contacts WHERE id = ? AND client_id = ?",
                (contact_id, client_id),
            )
            if result.rowcount == 0:
                raise ContactNotFoundError(contact_id)

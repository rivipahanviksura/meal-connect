from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.common import DatabaseText


AccountStatusInput = Literal["active", "suspended"]


class AdminAccountStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    account_status: AccountStatusInput
    reason: DatabaseText = Field(min_length=10, max_length=2000)


class AdminAccount(BaseModel):
    user_id: int
    first_name: str
    last_name: str
    email: str
    role: str
    account_status: str
    created_at: datetime
    updated_at: datetime


class AdminAccountListResponse(BaseModel):
    data: list[AdminAccount]


class AdminAccountResponse(BaseModel):
    data: AdminAccount

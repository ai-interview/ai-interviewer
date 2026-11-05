"""Supabase bearer-token verification for FastAPI endpoints."""

from functools import lru_cache
from typing import Annotated

from fastapi import Header, HTTPException, status
from supabase import create_client

from app.config import get_settings


class SupabaseAuthConfigurationError(RuntimeError):
    """Raised when the API cannot validate Supabase access tokens."""


@lru_cache
def get_supabase_auth_client():
    """Create one client used only to verify user access tokens."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_publishable_key:
        raise SupabaseAuthConfigurationError("Supabase API authentication is not configured.")

    return create_client(settings.supabase_url, settings.supabase_publishable_key)


def bearer_token(authorization: str) -> str:
    """Pull the token out of an `Authorization: Bearer <token>` header."""
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Expected a Bearer token.",
        )
    return token


def require_user_id(authorization: Annotated[str | None, Header()] = None) -> str:
    """Return the verified caller's Supabase user ID or reject the request."""
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authorization token.",
        )

    token = bearer_token(authorization)
    try:
        response = get_supabase_auth_client().auth.get_user(token)
    except SupabaseAuthConfigurationError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured on the API.",
        ) from exc
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session is invalid or has expired. Please sign in again.",
        ) from exc

    if not response.user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your session is invalid or has expired. Please sign in again.",
        )

    return response.user.id


def require_access_token(authorization: Annotated[str | None, Header()] = None) -> str:
    """Verify the caller like require_user_id, but return their token for RLS-scoped queries."""
    require_user_id(authorization)
    return bearer_token(authorization)

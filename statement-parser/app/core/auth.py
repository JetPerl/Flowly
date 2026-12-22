import logging
import threading

import jwt
from fastapi import Header, HTTPException
from jwt import InvalidTokenError, PyJWKClient, PyJWKClientError

from app.core.config import settings

logger = logging.getLogger("statement-parser.auth")

_JWKS_CLIENTS: dict[str, PyJWKClient] = {}
_JWKS_LOCK = threading.Lock()


def _get_jwks_client(jwks_url: str) -> PyJWKClient:
    with _JWKS_LOCK:
        client = _JWKS_CLIENTS.get(jwks_url)
        if client is None:
            client = PyJWKClient(
                jwks_url,
                cache_keys=True,
                lifespan=max(30, int(settings.keycloak_jwks_cache_seconds)),
            )
            _JWKS_CLIENTS[jwks_url] = client
        return client


def reset_jwks_cache() -> None:
    with _JWKS_LOCK:
        _JWKS_CLIENTS.clear()


def verify_service_jwt(authorization: str | None = Header(default=None)) -> dict | None:
    """
    FastAPI dependency enforcing Keycloak M2M (client_credentials) JWT verification.
    - Disabled when `KEYCLOAK_ISSUER_URI` is unset (local offline tests/benchmarks).
    - When enabled: validates RS256/ES256 signature against Keycloak JWKS, verifies `iss` & `exp`,
      checks `azp == keycloak_allowed_client_id`, and rejects regular human user tokens when
      `keycloak_require_service_account=True`.
    """
    issuer = (settings.keycloak_issuer_uri or "").strip().rstrip("/")
    if not issuer:
        return None

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Требуется Bearer-токен аутентификации")

    token = authorization[7:].strip()
    if not token:
        raise HTTPException(status_code=401, detail="Передан пустой Bearer-токен")

    jwks_url = (settings.keycloak_jwks_url or "").strip() or f"{issuer}/protocol/openid-connect/certs"
    try:
        jwk_client = _get_jwks_client(jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        claims: dict = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256", "RS384", "RS512", "ES256", "ES384", "ES512"],
            issuer=issuer,
            options={"verify_aud": False, "require": ["exp", "iss"]},
        )
    except PyJWKClientError as exc:
        logger.error("Failed to fetch Keycloak JWKS from %s: %s", jwks_url, exc)
        raise HTTPException(status_code=503, detail="Сервис аутентификации временно недоступен") from exc
    except InvalidTokenError as exc:
        logger.warning("Rejected invalid JWT: %s", exc)
        raise HTTPException(status_code=401, detail="Недействительный или истёкший токен") from exc

    allowed_client = settings.keycloak_allowed_client_id.strip()
    if allowed_client:
        azp = str(claims.get("azp") or "")
        if azp != allowed_client:
            logger.warning("Rejected JWT with unexpected azp=%r (expected %r)", azp, allowed_client)
            raise HTTPException(status_code=403, detail="Недостаточно прав для вызова сервиса")

        if settings.keycloak_require_service_account:
            preferred_username = str(claims.get("preferred_username") or "")
            client_id_claim = str(claims.get("client_id") or claims.get("clientId") or "")
            is_service_account = (
                preferred_username == f"service-account-{allowed_client}"
                or client_id_claim == allowed_client
            )
            if not is_service_account:
                logger.warning(
                    "Rejected non-service-account JWT (azp=%r, preferred_username=%r)",
                    azp,
                    preferred_username,
                )
                raise HTTPException(status_code=403, detail="Доступ разрешён только для сервисного аккаунта")

    return claims


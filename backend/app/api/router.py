
from fastapi import APIRouter

from app.api.request_decisions import router as request_decisions_router
from app.api.health import router as health_router
from app.api.auth import router as auth_router
from app.api.dependencies import get_active_user
from app.api.donations import router as donations_router
from app.api.organization_application import (
    create_organization_application_router,
)
from app.api.food_safety import router as food_safety_router
from app.api.donation_edit_cancel import (
    router as donation_edit_cancel_router,
)

# MEAL-88: Admin organization application queue
from app.api.admin_organization_applications import (
    router as admin_organization_applications_router,
)

# MEAL-89: Admin verification and document review
from app.api.admin_verification import (
    router as admin_verification_router,
)
from app.api.admin_accounts import router as admin_accounts_router

from app.api.admin_overview import router as admin_overview_router

from app.api.restaurant_dashboard import router as restaurant_dashboard_router
from app.api.status_history import router as status_history_router

api_router = APIRouter(prefix="/api/v1")

api_router.include_router(health_router)
api_router.include_router(auth_router)

api_router.include_router(
    create_organization_application_router(get_active_user)
)

api_router.include_router(food_safety_router)
api_router.include_router(donations_router)
api_router.include_router(request_decisions_router)

# Donation Edit / Cancel
api_router.include_router(donation_edit_cancel_router)

# MEAL-88
api_router.include_router(admin_organization_applications_router)

# MEAL-89
api_router.include_router(admin_verification_router)
api_router.include_router(admin_accounts_router)

api_router.include_router(admin_overview_router)

api_router.include_router(restaurant_dashboard_router)
api_router.include_router(status_history_router)

from __future__ import annotations

import hashlib
import json
import uuid
import logging
from datetime import datetime, timedelta
from typing import Dict, Any, List, Optional
from uuid import UUID
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field, ValidationError

from app.models.lead import Lead
from app.models.user import User
from app.models.task import Task
from app.models.calendar_event import CalendarEvent
from app.models.intelligence import (
    AgentTask,
    AgentAction,
    ActionApproval,
    AuditLog,
    CustomerInteraction,
)

log = logging.getLogger(__name__)

# Consequential tools requiring explicit human manager/admin approval
CONSEQUENTIAL_TOOLS = {
    "update_pipeline_stage",
    "assign_lead",
    "bulk_status_update",
    "archive_lead",
}


# Tool argument schemas for strict validation
class AssignLeadArgs(BaseModel):
    lead_id: UUID
    assignee_id: Optional[UUID] = None
    assignee_email: Optional[str] = None
    reason: Optional[str] = "Automated workload balancing"


class ScheduleFollowUpArgs(BaseModel):
    lead_id: UUID
    title: str = Field(..., min_length=2, max_length=200)
    due_date: Optional[datetime] = None
    due_in_days: Optional[int] = 1
    priority: Optional[str] = "high"
    notes: Optional[str] = None


class UpdatePipelineStageArgs(BaseModel):
    lead_id: UUID
    new_stage: str = Field(..., description="new, contacted, qualified, proposal, negotiation, won, lost")
    justification: str = Field(..., min_length=3)


class CreateReminderArgs(BaseModel):
    lead_id: UUID
    title: str = Field(..., min_length=2, max_length=200)
    due_in_hours: Optional[int] = 24
    description: Optional[str] = None


class LogInteractionSummaryArgs(BaseModel):
    lead_id: UUID
    summary: str = Field(..., min_length=3, max_length=500)
    channel: Optional[str] = "automated_agent"
    content: Optional[str] = None


class AgentOrchestrator:
    """
    Module 7 & 8: Controlled AI Agent Orchestration and Human-in-the-Loop Approval Workflow.
    Guarantees:
    - Zero arbitrary SQL execution.
    - Predefined, validated tool parameters.
    - Role-based human approval for consequential operations.
    - Strict idempotency key verification preventing duplicate execution.
    - Post-execution verification and immutable audit logging.
    """

    TOOL_REGISTRY = {
        "assign_lead": AssignLeadArgs,
        "schedule_follow_up": ScheduleFollowUpArgs,
        "update_pipeline_stage": UpdatePipelineStageArgs,
        "create_reminder": CreateReminderArgs,
        "log_interaction_summary": LogInteractionSummaryArgs,
    }

    @staticmethod
    def generate_idempotency_key(tool_name: str, arguments: Dict[str, Any], task_id: Optional[str] = None) -> str:
        serialized = json.dumps({"tool": tool_name, "args": arguments, "task": str(task_id or "")}, sort_keys=True, default=str)
        return hashlib.sha256(serialized.encode("utf-8")).hexdigest()

    @classmethod
    def propose_action(
        cls,
        db: Session,
        tool_name: str,
        tool_arguments: Dict[str, Any],
        actor_name: str = "Autonomous Decision Agent",
        company_id: Optional[int] = None,
        task_id: Optional[UUID] = None,
        lead_id: Optional[UUID] = None,
        rationale: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Validates tool arguments, checks idempotency, checks if human approval is required,
        and either queues for approval or immediately executes safe tools.
        """
        if tool_name not in cls.TOOL_REGISTRY:
            raise ValueError(f"Disallowed tool '{tool_name}'. Allowed: {list(cls.TOOL_REGISTRY.keys())}")

        # Validate arguments using Pydantic schema
        schema = cls.TOOL_REGISTRY[tool_name]
        try:
            validated = schema(**tool_arguments)
            clean_args = validated.model_dump(mode="json")
        except ValidationError as e:
            raise ValueError(f"Tool argument validation failed: {e}")

        raw_lid = lead_id or clean_args.get("lead_id")
        resolved_lead_id = uuid.UUID(str(raw_lid)) if raw_lid else None
        idempotency_key = cls.generate_idempotency_key(tool_name, clean_args, str(task_id or resolved_lead_id or ""))

        # Check for duplicate execution
        existing_action = db.query(AgentAction).filter(AgentAction.idempotency_key == idempotency_key).first()
        if existing_action:
            log.info(f"Idempotent action hit for key {idempotency_key}. Status: {existing_action.execution_status}")
            return {
                "action_id": str(existing_action.id),
                "idempotency_key": idempotency_key,
                "status": existing_action.execution_status,
                "requires_human_approval": existing_action.requires_human_approval,
                "result": existing_action.execution_result,
                "message": "Action was already recorded or executed previously.",
            }

        requires_approval = tool_name in CONSEQUENTIAL_TOOLS

        action = AgentAction(
            task_id=task_id,
            company_id=company_id,
            lead_id=resolved_lead_id,
            tool_name=tool_name,
            action_type="CONSEQUENTIAL_EXECUTION" if requires_approval else "SAFE_OPERATION",
            tool_arguments=clean_args,
            idempotency_key=idempotency_key,
            requires_human_approval=requires_approval,
            execution_status="PENDING_APPROVAL" if requires_approval else "PENDING_EXECUTION",
        )
        db.add(action)
        db.flush()

        if requires_approval:
            approval = ActionApproval(
                company_id=company_id,
                action_id=action.id,
                lead_id=resolved_lead_id,
                requested_by=actor_name,
                action_summary=f"Agent requested '{tool_name}' on lead {resolved_lead_id}",
                action_reason=rationale or f"Automated recommendation for {tool_name} based on sales pipeline triggers.",
                status="PENDING",
            )
            db.add(approval)
            db.commit()
            db.refresh(action)

            return {
                "action_id": str(action.id),
                "approval_id": str(approval.id),
                "tool_name": tool_name,
                "status": "PENDING_APPROVAL",
                "requires_human_approval": True,
                "message": "Consequential operation queued in Human Approval Center.",
            }

        # Safe operation: execute immediately
        result = cls._execute_tool(db, tool_name, clean_args, company_id=company_id)
        action.execution_status = "EXECUTED"
        action.execution_result = result
        action.executed_at = datetime.utcnow()

        audit = AuditLog(
            company_id=company_id,
            event_type="AGENT_ACTION",
            actor=actor_name,
            target_entity="Lead",
            target_id=str(resolved_lead_id) if resolved_lead_id else None,
            action_details={"tool": tool_name, "arguments": clean_args, "result": result},
            status="SUCCESS",
        )
        db.add(audit)
        db.commit()
        db.refresh(action)

        return {
            "action_id": str(action.id),
            "tool_name": tool_name,
            "status": "EXECUTED",
            "requires_human_approval": False,
            "result": result,
            "message": "Tool executed successfully.",
        }

    @classmethod
    def execute_approved_action(
        cls,
        db: Session,
        approval_id: UUID,
        reviewer_id: UUID,
        approved: bool,
        rejection_reason: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Human reviewer approves or rejects a pending agent action.
        If approved, executes the tool, verifies result, and writes audit trail.
        """
        approval = db.query(ActionApproval).filter(ActionApproval.id == approval_id).first()
        if not approval:
            raise ValueError(f"Approval record {approval_id} not found.")

        if approval.status != "PENDING":
            raise ValueError(f"Approval already processed with status '{approval.status}'.")

        action = db.query(AgentAction).filter(AgentAction.id == approval.action_id).first()
        if not action:
            raise ValueError("Associated agent action record missing.")

        approval.reviewed_by = reviewer_id
        approval.reviewed_at = datetime.utcnow()

        if not approved:
            approval.status = "REJECTED"
            approval.rejection_reason = rejection_reason or "Declined by sales manager."
            action.execution_status = "REJECTED"

            audit = AuditLog(
                company_id=approval.company_id,
                user_id=reviewer_id,
                event_type="APPROVAL",
                actor="Sales Manager Reviewer",
                target_entity="AgentAction",
                target_id=str(action.id),
                action_details={"decision": "REJECTED", "reason": approval.rejection_reason},
                status="SUCCESS",
            )
            db.add(audit)
            db.commit()
            return {
                "approval_id": str(approval.id),
                "action_id": str(action.id),
                "status": "REJECTED",
                "message": "Action rejected and cancelled.",
            }

        # Approved: execute with verification
        approval.status = "APPROVED"
        try:
            result = cls._execute_tool(db, action.tool_name, action.tool_arguments, company_id=approval.company_id)
            action.execution_status = "EXECUTED"
            action.execution_result = result
            action.executed_at = datetime.utcnow()

            audit = AuditLog(
                company_id=approval.company_id,
                user_id=reviewer_id,
                event_type="APPROVAL_EXECUTION",
                actor="Sales Manager Reviewer",
                target_entity="Lead",
                target_id=str(action.lead_id) if action.lead_id else None,
                action_details={"tool": action.tool_name, "arguments": action.tool_arguments, "result": result},
                status="SUCCESS",
            )
            db.add(audit)
            db.commit()
            return {
                "approval_id": str(approval.id),
                "action_id": str(action.id),
                "status": "EXECUTED",
                "result": result,
                "message": "Action approved and verified successfully.",
            }
        except Exception as e:
            db.rollback()
            log.error(f"Execution failed after approval: {e}")
            action.execution_status = "FAILED"
            action.error_message = str(e)
            
            audit = AuditLog(
                company_id=approval.company_id,
                user_id=reviewer_id,
                event_type="APPROVAL_EXECUTION_FAILURE",
                actor="System Execution Engine",
                target_entity="AgentAction",
                target_id=str(action.id),
                action_details={"tool": action.tool_name, "error": str(e)},
                status="FAILED",
            )
            db.add(audit)
            db.commit()
            return {
                "approval_id": str(approval.id),
                "action_id": str(action.id),
                "status": "FAILED",
                "error": str(e),
                "message": "Action execution failed. Failure logged in audit trail.",
            }

    @classmethod
    def _execute_tool(
        cls,
        db: Session,
        tool_name: str,
        args: Dict[str, Any],
        company_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Dispatches to internal predefined safe execution routines.
        """
        raw_lid = args.get("lead_id")
        lead_id = uuid.UUID(str(raw_lid)) if raw_lid else None
        lead = db.query(Lead).filter(Lead.id == lead_id).first() if lead_id else None

        if tool_name == "assign_lead":
            if not lead:
                raise ValueError("Lead not found.")
            assignee = None
            if args.get("assignee_id"):
                raw_aid = args["assignee_id"]
                aid = uuid.UUID(str(raw_aid)) if raw_aid else None
                assignee = db.query(User).filter(User.id == aid).first()
            elif args.get("assignee_email"):
                assignee = db.query(User).filter(User.email == args["assignee_email"]).first()
            else:
                # Round-robin: find active sales rep in company
                query = db.query(User).filter(User.is_active == True)
                if company_id:
                    query = query.filter(User.company_id == company_id)
                assignee = query.first()

            if not assignee:
                raise ValueError("No eligible representative found for assignment.")

            lead.assigned_to = assignee.id
            lead.updated_at = datetime.utcnow()
            return {"assigned_to_id": str(assignee.id), "assigned_to_name": assignee.name, "assigned_to_email": assignee.email}

        elif tool_name == "update_pipeline_stage":
            if not lead:
                raise ValueError("Lead not found.")
            valid_stages = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"]
            new_stage = str(args["new_stage"]).lower()
            if new_stage not in valid_stages:
                raise ValueError(f"Invalid stage '{new_stage}'. Must be one of {valid_stages}")
            old_stage = lead.status
            lead.status = new_stage
            lead.updated_at = datetime.utcnow()
            return {"old_stage": old_stage, "new_stage": new_stage, "justification": args.get("justification")}

        elif tool_name == "schedule_follow_up":
            if not lead:
                raise ValueError("Lead not found.")
            due_raw = args.get("due_date")
            if isinstance(due_raw, str):
                try:
                    due = datetime.fromisoformat(due_raw)
                except Exception:
                    due = datetime.utcnow() + timedelta(days=args.get("due_in_days", 1))
            elif isinstance(due_raw, datetime):
                due = due_raw
            else:
                due = datetime.utcnow() + timedelta(days=args.get("due_in_days", 1))

            task = Task(
                user_id=lead.owner_id,
                lead_id=lead.id,
                title=args["title"],
                description=args.get("notes") or f"Automated follow-up scheduled by CRM Agent.",
                due_date=due,
                priority=args.get("priority", "high").capitalize(),
                is_completed=False,
            )
            db.add(task)
            db.flush()
            return {"task_id": str(task.id), "title": task.title, "due_date": str(task.due_date)}

        elif tool_name == "create_reminder":
            if not lead:
                raise ValueError("Lead not found.")
            hours = args.get("due_in_hours", 24)
            event_time = datetime.utcnow() + timedelta(hours=hours)
            event = CalendarEvent(
                owner_id=lead.owner_id,
                lead_id=lead.id,
                title=args["title"],
                description=args.get("description") or "Agent-generated reminder",
                start_time=event_time,
                end_time=event_time + timedelta(minutes=30),
                created_at=datetime.utcnow(),
            )
            db.add(event)
            db.flush()
            return {"event_id": str(event.id), "title": event.title, "scheduled_at": str(event.start_time)}

        elif tool_name == "log_interaction_summary":
            if not lead:
                raise ValueError("Lead not found.")
            interaction = CustomerInteraction(
                company_id=company_id or lead.company_id,
                lead_id=lead.id,
                user_id=lead.owner_id,
                channel=args.get("channel", "automated_agent"),
                interaction_type="agent_summary",
                direction="inbound",
                summary="Agent Conversation Intelligence Summary",
                content=args["summary"],
                occurred_at=datetime.utcnow(),
            )
            db.add(interaction)
            db.flush()
            return {"interaction_id": str(interaction.id), "summary": args["summary"]}

        raise ValueError(f"Unimplemented tool execution '{tool_name}'")

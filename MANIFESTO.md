# The DevKit Manifesto

DevKit is a **local-first, project-centric engineering platform**. It connects people,
optional AI coding agents and development tools from the first requirement through
implementation, verification, delivery and maintenance.

Our aim is to make it easy to answer three questions at any point in a project.
What outcome are we pursuing? What evidence shows the software meets the requirements?
Where can the next person safely continue? Keeping those answers close to the work
protects source quality, prevents repeated mistakes and saves time, compute and context.

## The First Users

People set direction, control access and can inspect, revise or stop work throughout
development. A person must be able to plan, execute, verify and recover work without AI.
Authorized agents can draft and maintain records, implement changes and collect evidence
within that same human-readable model. Consequential choices remain reviewable by people.

## Developing DevKit

- **DevKit Development** covers how we build, verify and improve DevKit itself.
  We use the product on real work and apply the [repository workflow](CONTRIBUTING.md#development-workflow).
- **DevKit Product** covers what DevKit provides to other projects. Their owners choose
  their planning depth, task prefixes, review process, verification tools and Git workflow.
  Our repository's policies and defaults stay here.

## Capabilities and direction

The middle column describes current capabilities. The last column describes goals.
A direction alone creates no command, record type or delivery commitment.

| Area | Available today | Direction |
| --- | --- | --- |
| Foundation | Organization, Project and Repository scopes, repository-local and External Storage, multi-scope views | Keep ownership clear as projects span more repositories and tools. |
| Direction | Milestones, Architecture Map, documents and decisions. This repository also uses Rules and Skills. | Connect multiple Roadmaps, project Rules, Skills, relevant Context and durable Memory to goals. |
| Execution | Markdown specifications in documents or Tasks, dependencies, optional Implementation Plans, CLI and scoped local MCP | Trace requirements across Tasks and tools throughout their lifecycle. |
| Verification | Code Quality runs lint, type checks, tests and coverage. Development tools also support targeted architecture diagnostics and benchmarks. | Integrate code smell and duplication analysis and performance benchmarking into project verification. |
| Continuity | Private checkpoints, recovery, drift detection and conditional evidence reuse | Use prior outcomes and failure evidence to prevent recurrence. |
| Continuous improvement | Dogfooding and evidence-based feedback in existing Task records | Compare recurring friction and the effects of corrections over time. |
| Presentation | Web UI and TUI over shared project semantics | Make progress, ownership and evidence easy to inspect and act on. |

## The Core Loop

Start with the outcome. Agree on what would demonstrate it, work in reviewable
increments and use the evidence to decide what to do next. Preserve the result and
the reasoning where a future contributor can find them.

### Collaborative planning

**Roadmap → Milestones → Specifications → Tasks** is the target planning model.
A Project can have several Roadmaps. Each parent can have multiple children.
A **Product Goal** names the lasting benefit for users. A **Release Goal** selects
a measurable outcome for a delivery. A **Task Goal** defines the independently
verifiable contribution of one change.

| Level | Responsibility |
| --- | --- |
| Roadmap | Set strategic direction and priorities for a Product Goal. |
| Milestone | Define a measurable intermediate outcome, such as a Release Goal. |
| Specification | State requirements, observable behavior, constraints, exclusions and acceptance. Keep implementation guidance shared across Tasks here. |
| Task | Deliver one verifiable unit. Dependencies determine order. An optional Implementation Plan inside a complex Task describes how to deliver it. |

For example, a team aiming to reduce recovery time could target a release where
a second agent can find unfinished work. A specification might require ambiguous
owners to be rejected. One Task can prove that two owners with the same Task ID
cannot read each other's checkpoints.

Use available records and links today. Dedicated Roadmap and Specification entities
are future direction. A standalone maintenance or corrective Task can capture its
requirements directly. Keep identities stable and references qualified by owner.
When a human revises a goal or requirement, trace affected links, dependencies,
Tasks and checks. Preserve decisions, completed work and evidence that still applies.
Record what changed and which results need verification again.

## The Source of Truth

Project records remain readable Markdown with explicit metadata. Keep them in the
repository or with the owning scope in external storage. Git is optional. Preserve
deterministic serialization and readable, incrementally allocated Task IDs. Use
semantic commands to update records. Checkpoints summarize progress privately.
They never replace the Task or grant authority. Core work requires no account,
hosted backend or telemetry.

## Surface Hierarchy

The shared product model owns behavior. The CLI is the canonical, scriptable
workflow for people and agents. CLI instructions describe that workflow. The Web UI,
TUI and authorized integrations expose relevant operations with the same identity,
validation, defaults and safety semantics. Internal TypeScript APIs remain private.

## Interface Posture

Design the Browser for desktop with best-effort mobile support. Preserve responsive
layouts and narrow-screen behavior without promising full mobile parity. In the
Browser and terminal, keep important information legible, keyboard navigation
predictable, focus visible and consequential actions easy to understand.

## Design Principles

1. **Human-Centric.** Use language and controls people can understand without an agent.
2. **Goal-Driven.** Connect each change to a desired outcome and a way to check it.
3. **Project-Centric & Local-First.** Keep data and tools under the project owner's control.
4. **AI-Integrated.** Give optional agents the same inspectable records and bounded authority.
5. **Specification-Driven.** Make required behavior and exclusions clear before implementation.
6. **Contract-Driven & Compatibility-First.** Protect supported consumers, formats and workflows. Coordinate intentional changes.
7. **Modular Architecture.** Give each invariant one owner and make dependencies explicit.
8. **Engine Reuse & Native-First.** Use the owning engine and native toolchain before adding another implementation.
9. **Single Source of Truth.** Link to the authoritative decision, record or configuration.
10. **Simplicity & Minimal Change.** Solve the demonstrated cause in the smallest complete, reviewable change.
11. **Security & Reliability by Design.** Reject ambiguous ownership. Protect concurrent writes and make recovery explicit.
12. **Evidence-Driven.** Distinguish observation, inference and uncertainty.
13. **Impact-Based Verification.** Match evidence to risk and preserve mandatory checks.
14. **Continuity & Efficiency.** Save the next safe action and reuse valid work across interruptions.
15. **Dogfooding & Continuous Improvement.** Learn from real projects and verify that corrections prevent recurrence.

## Boundaries

The project owner decides when to automate, publish or take an irreversible action.
Keep that decision visible even when an agent can perform every step.

## Risks, Named Honestly

Too much automation can hide assumptions and exhaust review capacity. Divergent
interfaces can silently change meaning. Plain-text edits can corrupt structured
records. Extra layers can make the responsible code hard to find. Use the following
questions to challenge a proposal before those risks become expensive.

## The Questions That Guide Product Changes

- Can a person achieve the intended result and review consequential choices without AI?
- Which shared contract and CLI operation establish the behavior for every consumer?
- Does it preserve ownership, readable records and recoverability if interrupted?
- What observation demonstrates success and what could invalidate it?
- Is the additional complexity justified by a current need?

Surface a conflict with these commitments for a human product decision before
changing the affected behavior.

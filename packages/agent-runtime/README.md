# @monad/agent-runtime

The provider-neutral execution host for third-party coding agents. It validates launch plans, owns subprocess and channel resources, bounds and orders incoming packets, drives resident or per-turn sessions, handles suspension and restoration, and exposes the adapter contract.

Provider packages depend on this package. Product packages should add policy and presentation around it instead of copying its process lifecycle.

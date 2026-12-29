import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AgentAssignmentService } from './AgentAssignmentService.js';

describe('AgentAssignmentService', () => {
  let userRepository: any;
  let plivoCredentialsRepository: any;
  let service: AgentAssignmentService;

  beforeEach(() => {
    userRepository = {
      findById: vi.fn(),
      findCallAgentsAndSupervisors: vi.fn(),
      findCallAgents: vi.fn(),
      edit: vi.fn().mockResolvedValue(undefined),
      logAgentActivity: vi.fn().mockResolvedValue(undefined),
    };
    plivoCredentialsRepository = {};
    service = new AgentAssignmentService(userRepository, plivoCredentialsRepository);
  });

  it('assigns lowest available agent number and logs online activity', async () => {
    userRepository.findById.mockResolvedValue({
      _id: 'u3',
      role: 'call_agent',
      isCallAgentActive: false,
    });
    userRepository.findCallAgentsAndSupervisors.mockResolvedValue([
      { _id: 'u1', agent: 'agent_1', isCallAgentActive: true },
      { _id: 'u2', agent: 'agent_3', isCallAgentActive: true },
    ]);

    const assigned = await service.assignAgentNumber('u3');

    expect(assigned).toBe('agent_2');
    expect(userRepository.edit).toHaveBeenCalledWith(
      'u3',
      expect.objectContaining({
        agent: 'agent_2',
        isCallAgentActive: true,
        isBusy: false,
        currentCallUuid: null,
      }),
      undefined,
    );
    expect(userRepository.logAgentActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u3',
        role: 'call_agent',
        event: 'online',
        reason: 'sip_assigned',
      }),
      undefined,
    );
  });

  it('releases active agent and logs offline activity', async () => {
    userRepository.findById.mockResolvedValue({
      _id: 'u1',
      role: 'supervisor',
      isCallAgentActive: true,
    });

    await service.releaseAgentNumber('u1');

    expect(userRepository.edit).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        agent: 'not_available',
        isCallAgentActive: false,
        isBusy: false,
      }),
      undefined,
    );
    expect(userRepository.logAgentActivity).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        role: 'supervisor',
        event: 'offline',
        reason: 'sip_released',
      }),
      undefined,
    );
  });

  it('finds lowest-numbered free available agent', async () => {
    userRepository.findCallAgents.mockResolvedValue([
      { _id: 'u1', agent: 'agent_1', isCallAgentActive: true, isBusy: true },
      { _id: 'u2', agent: 'agent_4', isCallAgentActive: true, isBusy: false },
      { _id: 'u3', agent: 'agent_2', isCallAgentActive: true, isBusy: false },
      { _id: 'u4', agent: 'not_available', isCallAgentActive: true, isBusy: false },
    ]);

    const available = await service.findAvailableAgent();
    expect(available?._id).toBe('u3');
  });

  it('returns null when no agent is available', async () => {
    userRepository.findCallAgents.mockResolvedValue([
      { _id: 'u1', agent: 'agent_1', isCallAgentActive: true, isBusy: true },
    ]);

    await expect(service.findAvailableAgent()).resolves.toBeNull();
  });

  it('marks agent as busy with call details', async () => {
    await service.markAgentAsBusy('u1', 'call-uuid-1', '+919876543210');

    expect(userRepository.edit).toHaveBeenCalledWith(
      'u1',
      expect.objectContaining({
        isBusy: true,
        currentCallUuid: 'call-uuid-1',
        currentCallPhoneNumber: '+919876543210',
      }),
      undefined,
    );
  });
});

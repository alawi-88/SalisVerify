import { Injectable, Logger, NotFoundException, BadRequestException } from '@nestjs/common';
import { prisma } from '@salis/database';
import { v4 as uuidv4 } from 'uuid';
import axios from 'axios';
import {
  FormFlow,
  FormSection,
  FormFlowField,
  FormFlowSubmission,
  SectionState,
  SubmissionStatus,
  WorkflowResult,
  SubmitSectionDto,
  SubmissionResponseDto,
  EnrichmentPipeline,
  DecisionRule,
  DataContext,
} from '../dto';
import { FormFlowService } from './form-flow.service';
import { PipelineExecutorService, PipelineExecutionResult, PipelineAudit, DecisionRuleAuditEntry } from './pipeline-executor.service';

/**
 * Form Flow Executor Service
 *
 * Handles the execution of form flows with:
 * - Silent workflow chaining
 * - Branching based on workflow results
 * - Auto-populating fields from previous workflow responses
 */
@Injectable()
export class ExecutorService {
  private readonly logger = new Logger(ExecutorService.name);
  private readonly orchestratorUrl: string;

  constructor(
    private readonly formFlowService: FormFlowService,
    private readonly pipelineExecutor: PipelineExecutorService,
  ) {
    this.orchestratorUrl = process.env.ORCHESTRATOR_URL || 'http://localhost:3003';
  }

  /**
   * Get tenant schema name
   */
  private getTenantSchema(tenantId: string): string {
    return `tenant_${tenantId.replace(/-/g, '_')}`;
  }

  // ============================================================================
  // Submission Management
  // ============================================================================

  /**
   * Start a new form flow submission
   */
  async startSubmission(tenantId: string, formFlowId: string): Promise<FormFlowSubmission> {
    const formFlow = await this.formFlowService.getFormFlow(tenantId, formFlowId);

    // Find the initial section
    const initialSection = formFlow.sections.find(s => s.trigger.type === 'initial');
    if (!initialSection) {
      throw new BadRequestException('Form flow has no initial section');
    }

    const schema = this.getTenantSchema(tenantId);
    const id = uuidv4();

    // Initialize section states
    const sectionStates: Record<string, SectionState> = {};
    for (const section of formFlow.sections) {
      sectionStates[section.id] = {
        status: section.id === initialSection.id ? 'active' : 'pending',
      };
    }

    // Create submission record
    await prisma.$executeRawUnsafe(`
      INSERT INTO ${schema}.form_flow_submissions (
        id, form_flow_id, status, current_section_id, section_states,
        collected_data, verification_ids, created_at, updated_at
      )
      VALUES (
        $1::uuid, $2::uuid, 'in_progress', $3, $4::jsonb,
        '{}'::jsonb, '[]'::jsonb, NOW(), NOW()
      )
    `, id, formFlowId, initialSection.id, JSON.stringify(sectionStates));

    this.logger.log({
      message: 'Form flow submission started',
      submissionId: id,
      formFlowId,
      tenantId,
    });

    return this.getSubmission(tenantId, id);
  }

  /**
   * Get a submission by ID
   */
  async getSubmission(tenantId: string, submissionId: string): Promise<FormFlowSubmission> {
    const schema = this.getTenantSchema(tenantId);

    const result = await prisma.$queryRawUnsafe<any[]>(`
      SELECT
        id, form_flow_id as "formFlowId", status, current_section_id as "currentSectionId",
        section_states as "sectionStates", collected_data as "collectedData",
        verification_ids as "verificationIds",
        created_at as "createdAt", updated_at as "updatedAt"
      FROM ${schema}.form_flow_submissions
      WHERE id = $1::uuid
    `, submissionId);

    if (result.length === 0) {
      throw new NotFoundException(`Submission ${submissionId} not found`);
    }

    const row = result[0];
    return {
      id: row.id,
      formFlowId: row.formFlowId,
      tenantId,
      status: row.status,
      currentSectionId: row.currentSectionId,
      sectionStates: row.sectionStates || {},
      collectedData: row.collectedData || {},
      verificationIds: row.verificationIds || [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  /**
   * Update submission
   */
  private async updateSubmission(
    tenantId: string,
    submissionId: string,
    updates: Partial<Pick<FormFlowSubmission, 'status' | 'currentSectionId' | 'sectionStates' | 'collectedData' | 'verificationIds'>>
  ): Promise<void> {
    const schema = this.getTenantSchema(tenantId);
    const setClauses: string[] = ['updated_at = NOW()'];
    const values: any[] = [];
    let paramIndex = 1;

    if (updates.status !== undefined) {
      setClauses.push(`status = $${paramIndex++}`);
      values.push(updates.status);
    }
    if (updates.currentSectionId !== undefined) {
      setClauses.push(`current_section_id = $${paramIndex++}`);
      values.push(updates.currentSectionId);
    }
    if (updates.sectionStates !== undefined) {
      setClauses.push(`section_states = $${paramIndex++}::jsonb`);
      values.push(JSON.stringify(updates.sectionStates));
    }
    if (updates.collectedData !== undefined) {
      setClauses.push(`collected_data = $${paramIndex++}::jsonb`);
      values.push(JSON.stringify(updates.collectedData));
    }
    if (updates.verificationIds !== undefined) {
      setClauses.push(`verification_ids = $${paramIndex++}::jsonb`);
      values.push(JSON.stringify(updates.verificationIds));
    }

    values.push(submissionId);

    await prisma.$executeRawUnsafe(`
      UPDATE ${schema}.form_flow_submissions
      SET ${setClauses.join(', ')}
      WHERE id = $${paramIndex}::uuid
    `, ...values);
  }

  // ============================================================================
  // Section Submission
  // ============================================================================

  /**
   * Submit a section with user input data
   * Returns the next section to display or the final result
   */
  async submitSection(tenantId: string, dto: SubmitSectionDto): Promise<SubmissionResponseDto> {
    const submission = await this.getSubmission(tenantId, dto.submissionId);
    const formFlow = await this.formFlowService.getFormFlow(tenantId, submission.formFlowId);

    // Validate section
    const section = formFlow.sections.find(s => s.id === dto.sectionId);
    if (!section) {
      throw new BadRequestException(`Section ${dto.sectionId} not found`);
    }

    if (submission.sectionStates[dto.sectionId]?.status !== 'active') {
      throw new BadRequestException(`Section ${dto.sectionId} is not active`);
    }

    this.logger.debug({
      message: 'Submitting section',
      submissionId: dto.submissionId,
      sectionId: dto.sectionId,
      tenantId,
    });

    // Merge submitted data with collected data
    const newCollectedData = { ...submission.collectedData, ...dto.data };

    // Execute based on onComplete type
    let workflowResult: WorkflowResult | undefined;
    let verificationId: string | undefined;
    let workflowResponseData: Record<string, unknown> | undefined;
    let workflowDecisionDetails: { riskScore?: number; reasons?: string[]; riskLevel?: string } | undefined;
    let pipelineResult: PipelineExecutionResult | undefined;
    let dataContext: DataContext | undefined;

    if (section.onComplete?.type === 'trigger_workflow' && section.onComplete.workflowId) {
      // Legacy: Execute workflow directly
      const result = await this.executeWorkflow(
        tenantId,
        section.onComplete.workflowId,
        section,
        newCollectedData,
        submission
      );
      workflowResult = result.decision;
      verificationId = result.verificationId;
      workflowResponseData = result.responseData;
      workflowDecisionDetails = result.decisionDetails;

      // Store workflow response data for field mapping
      newCollectedData[`_workflow_${dto.sectionId}`] = workflowResponseData;
    } else if (section.onComplete?.type === 'run_pipeline' && section.onComplete.pipelineId) {
      // New: Execute enrichment pipeline
      const pipeline = formFlow.pipelines?.find(p => p.id === section.onComplete!.pipelineId);
      if (!pipeline) {
        throw new BadRequestException(`Pipeline ${section.onComplete.pipelineId} not found`);
      }

      // Build initial data context from collected data
      dataContext = {
        input: newCollectedData,
      };

      // Execute the pipeline
      pipelineResult = await this.pipelineExecutor.executePipeline(tenantId, pipeline, dataContext);
      dataContext = pipelineResult.context;

      // Store data context for later use (exclude 'input' to avoid circular reference)
      const { input: _input, ...contextWithoutInput } = dataContext;
      newCollectedData['_dataContext'] = contextWithoutInput;

      this.logger.debug({
        message: 'Pipeline execution completed',
        pipelineId: pipeline.id,
        actionType: pipelineResult.action.type,
      });
    } else if (section.onComplete?.type === 'evaluate_rules') {
      // Evaluate decision rules directly
      if (formFlow.decisionRules && formFlow.decisionRules.length > 0) {
        // Build context from existing data (restore 'input' from collectedData since we strip it when storing)
        const storedContext = newCollectedData['_dataContext'] as Record<string, unknown> | undefined;
        dataContext = storedContext
          ? { input: newCollectedData, ...storedContext } as DataContext
          : { input: newCollectedData };

        const decisionAction = this.pipelineExecutor.evaluateDecisionRules(formFlow.decisionRules, dataContext);
        if (decisionAction) {
          pipelineResult = {
            context: dataContext,
            action: { type: 'decision', decision: decisionAction.type as 'approve' | 'deny' | 'review', message: decisionAction.message || decisionAction.reason },
          };
        }
      }
    }

    // Auto-execute: No onComplete configured but form has pipelines
    // This handles the common case where the builder doesn't set section.onComplete
    if (!pipelineResult && !workflowResult && formFlow.pipelines && formFlow.pipelines.length > 0 && !section.onComplete?.type) {
      this.logger.log({
        message: 'Auto-executing pipelines (no onComplete configured)',
        pipelineCount: formFlow.pipelines.length,
        submissionId: dto.submissionId,
      });

      dataContext = { input: newCollectedData };
      const pipelineAudits: PipelineAudit[] = [];

      let pipelineChainError = false;
      for (const pipeline of formFlow.pipelines) {
        const result = await this.pipelineExecutor.executePipeline(tenantId, pipeline, dataContext);
        dataContext = result.context;
        if (result.audit) {
          pipelineAudits.push(result.audit);
        }

        // Check if any non-optional enrichment failed — stop the chain
        const hasNonOptionalError = result.audit?.enrichments.some(
          (e, idx) => e.status === 'error' && !pipeline.enrichments[idx]?.optional
        );
        if (hasNonOptionalError) {
          this.logger.warn({
            message: 'Pipeline chain stopped: non-optional enrichment failed',
            pipelineId: pipeline.id,
            pipelineName: pipeline.name,
          });

          // Store partial audit with error decision
          newCollectedData['_pipelineAudit'] = {
            pipelines: pipelineAudits,
            decisionRules: [],
            finalDecision: {
              type: 'error',
              message: 'Pipeline execution stopped due to enrichment error',
            },
            executedAt: new Date().toISOString(),
          };

          pipelineResult = {
            context: dataContext,
            action: {
              type: 'decision',
              decision: 'deny',
              message: 'Verification failed: provider returned an error',
            },
          };
          pipelineChainError = true;
          break;
        }
      }

      // Store data context (exclude 'input' to avoid circular reference)
      const { input: _autoInput, ...autoContextWithoutInput } = dataContext!;
      newCollectedData['_dataContext'] = autoContextWithoutInput;

      // After all pipelines, evaluate decision rules (only if no chain error)
      let decisionRuleAudits: DecisionRuleAuditEntry[] = [];
      if (!pipelineChainError && formFlow.decisionRules && formFlow.decisionRules.length > 0 && dataContext) {
        const { action: decisionAction, audit: ruleAudit } = this.pipelineExecutor.evaluateDecisionRulesWithAudit(formFlow.decisionRules, dataContext);
        decisionRuleAudits = ruleAudit;

        if (decisionAction) {
          const matchedRule = ruleAudit.find(r => r.matched);
          pipelineResult = {
            context: dataContext,
            action: {
              type: 'decision',
              decision: decisionAction.type as 'approve' | 'deny' | 'review',
              message: decisionAction.message || decisionAction.reason,
            },
          };

          // Store full audit trail
          newCollectedData['_pipelineAudit'] = {
            pipelines: pipelineAudits,
            decisionRules: decisionRuleAudits,
            finalDecision: {
              type: decisionAction.type,
              message: decisionAction.message || decisionAction.reason,
              matchedRuleId: matchedRule?.ruleId,
              matchedRuleName: matchedRule?.ruleName,
              escalatedToReview: matchedRule?.escalatedToReview || false,
              originalAction: matchedRule?.originalAction?.type,
              unknownFields: matchedRule?.unknownFields,
            },
            executedAt: new Date().toISOString(),
          };
        }
      } else if (!pipelineChainError) {
        // No decision rules matched - store audit without decision (but don't overwrite error audit)
        newCollectedData['_pipelineAudit'] = {
          pipelines: pipelineAudits,
          decisionRules: [],
          finalDecision: null,
          executedAt: new Date().toISOString(),
        };
      }
    }

    // Update section state with workflow execution details for visibility
    const newSectionStates = { ...submission.sectionStates };
    newSectionStates[dto.sectionId] = {
      status: 'completed',
      workflowResult,
      verificationId,
      data: dto.data,
      // Include workflow details for audit/visibility
      workflowDetails: workflowDecisionDetails ? {
        riskScore: workflowDecisionDetails.riskScore,
        reasons: workflowDecisionDetails.reasons,
        riskLevel: workflowDecisionDetails.riskLevel,
        executedAt: new Date().toISOString(),
      } : undefined,
    };

    // Track verification ID
    const newVerificationIds = [...submission.verificationIds];
    if (verificationId) {
      newVerificationIds.push(verificationId);
    }

    // Determine next step based on pipeline result or legacy branches
    let status: SubmissionStatus = 'in_progress';
    let currentSectionId: string | undefined;
    let responseNextSection: SubmissionResponseDto['nextSection'];
    let responseResult: SubmissionResponseDto['result'];

    // Handle pipeline result action
    if (pipelineResult) {
      const action = pipelineResult.action;

      if (action.type === 'decision') {
        // Final decision from pipeline
        if (action.decision === 'approve') {
          status = 'completed';
          responseResult = {
            decision: 'verified',
            message: action.message || formFlow.settings.successMessage || 'Verification successful!',
          };
        } else if (action.decision === 'deny') {
          status = 'failed';
          responseResult = {
            decision: 'denied',
            message: action.message || formFlow.settings.failureMessage || 'Verification failed.',
          };
        } else if (action.decision === 'review') {
          status = 'pending_review';
          responseResult = {
            decision: 'review',
            message: action.message || formFlow.settings.pendingMessage || 'Your submission is under review.',
          };
        }
      } else if (action.type === 'goto_section') {
        // Pipeline rule wants to show a specific section
        const targetSection = formFlow.sections.find(s => s.id === action.sectionId);
        if (targetSection) {
          currentSectionId = targetSection.id;
          newSectionStates[targetSection.id] = { status: 'active' };

          const preparedFields = this.prepareFieldsForDisplay(targetSection, newCollectedData);
          responseNextSection = {
            id: targetSection.id,
            name: targetSection.name,
            fields: preparedFields,
            isVisible: targetSection.sectionType === 'visible',
          };
        }
      } else if (action.type === 'run_pipeline') {
        // Chain through pipelines — supports unlimited depth (Pipeline 1 → 2 → 3 → ...)
        const chainAudits: PipelineAudit[] = [];
        if (pipelineResult?.audit) chainAudits.push(pipelineResult.audit);

        let currentAction = action;
        let chainBroken = false;
        const MAX_PIPELINE_CHAIN_DEPTH = 10; // Safety guard against infinite loops

        for (let depth = 0; depth < MAX_PIPELINE_CHAIN_DEPTH; depth++) {
          // Resolve next pipeline
          let nextPipeline;
          if (currentAction.pipelineId) {
            nextPipeline = formFlow.pipelines?.find(p => p.id === currentAction.pipelineId);
          }
          if (!nextPipeline && formFlow.pipelines) {
            const currentPipelineIndex = formFlow.pipelines.findIndex(
              p => p.enrichments.some(e => dataContext && e.outputKey in dataContext)
            );
            if (currentPipelineIndex >= 0 && currentPipelineIndex < formFlow.pipelines.length - 1) {
              nextPipeline = formFlow.pipelines[currentPipelineIndex + 1];
            }
          }

          if (!nextPipeline || !dataContext) {
            this.logger.warn({
              message: 'Pipeline chain broken: next pipeline not found',
              targetPipelineId: currentAction.pipelineId,
              depth,
            });
            break;
          }

          // Check if previous pipeline had non-optional errors before chaining
          const lastAudit = chainAudits[chainAudits.length - 1];
          if (lastAudit) {
            const sourcePipeline = formFlow.pipelines?.find(p => p.id === lastAudit.pipelineId);
            const hasNonOptionalError = lastAudit.enrichments.some(
              (e, idx) => e.status === 'error' && !sourcePipeline?.enrichments[idx]?.optional
            );
            if (hasNonOptionalError) {
              this.logger.warn({
                message: 'Pipeline chain stopped: non-optional enrichment error',
                pipelineId: lastAudit.pipelineId,
                pipelineName: lastAudit.pipelineName,
                depth,
              });

              newCollectedData['_pipelineAudit'] = {
                pipelines: chainAudits,
                decisionRules: [],
                finalDecision: {
                  type: 'error',
                  message: 'Pipeline chain stopped due to enrichment error',
                },
                executedAt: new Date().toISOString(),
              };

              status = 'failed';
              responseResult = {
                decision: 'denied',
                message: 'Verification failed: provider returned an error',
              };
              chainBroken = true;
              break;
            }
          }

          // Save intermediate state so data is persisted between pipeline hops
          const { input: _intermediateInput, ...intermediateContext } = dataContext;
          newCollectedData['_dataContext'] = intermediateContext;
          await this.updateSubmission(tenantId, dto.submissionId, {
            status: 'in_progress',
            currentSectionId: dto.sectionId,
            sectionStates: newSectionStates,
            collectedData: newCollectedData,
            verificationIds: newVerificationIds,
          });

          // Execute next pipeline in the chain
          const nextResult = await this.pipelineExecutor.executePipeline(tenantId, nextPipeline, dataContext);
          dataContext = nextResult.context;
          if (nextResult.audit) chainAudits.push(nextResult.audit);

          // Update stored context
          const { input: _chainInput, ...chainContextWithoutInput } = nextResult.context;
          newCollectedData['_dataContext'] = chainContextWithoutInput;

          this.logger.log({
            message: 'Pipeline chain step completed',
            pipelineId: nextPipeline.id,
            pipelineName: nextPipeline.name,
            nextActionType: nextResult.action.type,
            depth: depth + 1,
          });

          // Check the result action
          if (nextResult.action.type === 'run_pipeline') {
            // Continue the chain — loop will resolve the next pipeline
            currentAction = nextResult.action;
            continue;
          }

          if (nextResult.action.type === 'evaluate_decision_rules' && formFlow.decisionRules) {
            const { action: decisionAction, audit: ruleAudit } = this.pipelineExecutor.evaluateDecisionRulesWithAudit(formFlow.decisionRules, nextResult.context);

            if (decisionAction) {
              const matchedRule = ruleAudit.find(r => r.matched);
              if (decisionAction.type === 'approve') {
                status = 'completed';
                responseResult = { decision: 'verified', message: decisionAction.message || formFlow.settings.successMessage };
              } else if (decisionAction.type === 'deny') {
                status = 'failed';
                responseResult = { decision: 'denied', message: decisionAction.reason || formFlow.settings.failureMessage };
              } else if (decisionAction.type === 'review') {
                status = 'pending_review';
                responseResult = { decision: 'review', message: decisionAction.reason || formFlow.settings.pendingMessage };
              }

              newCollectedData['_pipelineAudit'] = {
                pipelines: chainAudits,
                decisionRules: ruleAudit,
                finalDecision: {
                  type: decisionAction.type,
                  message: decisionAction.message || decisionAction.reason,
                  matchedRuleId: matchedRule?.ruleId,
                  matchedRuleName: matchedRule?.ruleName,
                  escalatedToReview: matchedRule?.escalatedToReview || false,
                  originalAction: matchedRule?.originalAction?.type,
                  unknownFields: matchedRule?.unknownFields,
                },
                executedAt: new Date().toISOString(),
              };
            }
            chainBroken = true; // Not really broken — terminal action reached
            break;
          }

          if (nextResult.action.type === 'decision') {
            // Direct decision from pipeline postRules
            if (nextResult.action.decision === 'approve') {
              status = 'completed';
              responseResult = { decision: 'verified', message: nextResult.action.message || formFlow.settings.successMessage };
            } else if (nextResult.action.decision === 'deny') {
              status = 'failed';
              responseResult = { decision: 'denied', message: nextResult.action.message || formFlow.settings.failureMessage };
            } else if (nextResult.action.decision === 'review') {
              status = 'pending_review';
              responseResult = { decision: 'review', message: nextResult.action.message || formFlow.settings.pendingMessage };
            }

            newCollectedData['_pipelineAudit'] = {
              pipelines: chainAudits,
              decisionRules: [],
              finalDecision: {
                type: nextResult.action.decision,
                message: nextResult.action.message,
              },
              executedAt: new Date().toISOString(),
            };
            chainBroken = true;
            break;
          }

          if (nextResult.action.type === 'goto_section') {
            const gotoAction = nextResult.action as { type: 'goto_section'; sectionId: string };
            const targetSection = formFlow.sections.find(s => s.id === gotoAction.sectionId);
            if (targetSection) {
              currentSectionId = targetSection.id;
              newSectionStates[targetSection.id] = { status: 'active' };
              const preparedFields = this.prepareFieldsForDisplay(targetSection, newCollectedData);
              responseNextSection = {
                id: targetSection.id,
                name: targetSection.name,
                fields: preparedFields,
                isVisible: targetSection.sectionType === 'visible',
              };
            }
            chainBroken = true;
            break;
          }

          // Unknown action type — break to avoid infinite loop
          break;
        }
      } else if (action.type === 'evaluate_decision_rules') {
        // Evaluate decision rules with audit
        if (formFlow.decisionRules && formFlow.decisionRules.length > 0 && dataContext) {
          const { action: decisionAction, audit: ruleAudit } = this.pipelineExecutor.evaluateDecisionRulesWithAudit(formFlow.decisionRules, dataContext);
          if (decisionAction) {
            const matchedRule = ruleAudit.find(r => r.matched);

            // Store audit trail
            newCollectedData['_pipelineAudit'] = {
              pipelines: pipelineResult?.audit ? [pipelineResult.audit] : [],
              decisionRules: ruleAudit,
              finalDecision: {
                type: decisionAction.type,
                message: decisionAction.message || decisionAction.reason,
                matchedRuleId: matchedRule?.ruleId,
                matchedRuleName: matchedRule?.ruleName,
                escalatedToReview: matchedRule?.escalatedToReview || false,
                originalAction: matchedRule?.originalAction?.type,
                unknownFields: matchedRule?.unknownFields,
              },
              executedAt: new Date().toISOString(),
            };

            if (decisionAction.type === 'approve') {
              status = 'completed';
              responseResult = {
                decision: 'verified',
                message: decisionAction.message || formFlow.settings.successMessage || 'Verification successful!',
              };
            } else if (decisionAction.type === 'deny') {
              status = 'failed';
              responseResult = {
                decision: 'denied',
                message: decisionAction.reason || formFlow.settings.failureMessage || 'Verification failed.',
              };
            } else if (decisionAction.type === 'review') {
              status = 'pending_review';
              responseResult = {
                decision: 'review',
                message: decisionAction.reason || formFlow.settings.pendingMessage || 'Your submission is under review.',
              };
            } else if (decisionAction.type === 'goto_section') {
              const targetSection = formFlow.sections.find(s => s.id === decisionAction.sectionId);
              if (targetSection) {
                currentSectionId = targetSection.id;
                newSectionStates[targetSection.id] = { status: 'active' };

                const preparedFields = this.prepareFieldsForDisplay(targetSection, newCollectedData);
                responseNextSection = {
                  id: targetSection.id,
                  name: targetSection.name,
                  fields: preparedFields,
                  isVisible: targetSection.sectionType === 'visible',
                };
              }
            }
          } else {
            // No rules matched — use defaultDecision setting (defaults to 'review' for safety)
            const fallback = formFlow.settings.defaultDecision || 'review';
            if (fallback === 'approve') {
              status = 'completed';
              responseResult = { decision: 'verified', message: formFlow.settings.successMessage || 'Verification successful!' };
            } else if (fallback === 'deny') {
              status = 'failed';
              responseResult = { decision: 'denied', message: formFlow.settings.failureMessage || 'Verification failed.' };
            } else {
              status = 'pending_review';
              responseResult = { decision: 'review', message: formFlow.settings.pendingMessage || 'Your submission is under review.' };
            }
          }
        } else {
          // No decision rules defined — use defaultDecision setting (defaults to 'review' for safety)
          const fallback = formFlow.settings.defaultDecision || 'review';
          if (fallback === 'approve') {
            status = 'completed';
            responseResult = { decision: 'verified', message: formFlow.settings.successMessage || 'Verification successful!' };
          } else if (fallback === 'deny') {
            status = 'failed';
            responseResult = { decision: 'denied', message: formFlow.settings.failureMessage || 'Verification failed.' };
          } else {
            status = 'pending_review';
            responseResult = { decision: 'review', message: formFlow.settings.pendingMessage || 'Your submission is under review.' };
          }
        }
      }
    } else {
      // Legacy: Determine next section based on branches (workflow result)
      const nextSection = this.determineNextSection(formFlow, section, workflowResult);

      if (nextSection) {
        if (nextSection.type === 'success') {
          status = 'completed';
          responseResult = {
            decision: 'verified',
            message: formFlow.settings.successMessage || 'Verification successful!',
          };
        } else if (nextSection.type === 'failure') {
          status = 'failed';
          responseResult = {
            decision: 'denied',
            message: formFlow.settings.failureMessage || 'Verification failed.',
          };
        } else if (nextSection.type === 'pending') {
          status = 'pending_review';
          responseResult = {
            decision: 'review',
            message: formFlow.settings.pendingMessage || 'Your submission is under review.',
          };
        } else if (nextSection.type === 'section' && nextSection.section) {
          currentSectionId = nextSection.section.id;
          newSectionStates[nextSection.section.id] = { status: 'active' };

          // If section is silent, process it automatically
          if (nextSection.section.sectionType === 'silent') {
            // Prepare auto-filled data from workflow responses
            const autoFilledData = this.prepareAutoFilledData(nextSection.section, newCollectedData);

            // Save current state first
            await this.updateSubmission(tenantId, dto.submissionId, {
              status: 'in_progress',
              currentSectionId,
              sectionStates: newSectionStates,
              collectedData: newCollectedData,
              verificationIds: newVerificationIds,
            });

            // Recursively process silent section
            return this.submitSection(tenantId, {
              submissionId: dto.submissionId,
              sectionId: nextSection.section.id,
              data: autoFilledData,
            });
          }

          // Visible section - prepare fields with any pre-populated values
          const preparedFields = this.prepareFieldsForDisplay(nextSection.section, newCollectedData);
          responseNextSection = {
            id: nextSection.section.id,
            name: nextSection.section.name,
            fields: preparedFields,
            isVisible: true,
          };
        }
      } else {
        // No next section defined, default to success
        status = 'completed';
        responseResult = {
          decision: 'verified',
          message: formFlow.settings.successMessage || 'Verification successful!',
        };
      }
    }

    // Auto-complete silent sections based on pipeline/decision results
    this.autoCompleteSilentSections(formFlow, newSectionStates, newCollectedData);

    // Update submission
    await this.updateSubmission(tenantId, dto.submissionId, {
      status,
      currentSectionId,
      sectionStates: newSectionStates,
      collectedData: newCollectedData,
      verificationIds: newVerificationIds,
    });

    this.logger.log({
      message: 'Section submitted',
      submissionId: dto.submissionId,
      sectionId: dto.sectionId,
      workflowResult,
      status,
      nextSectionId: currentSectionId,
    });

    return {
      submissionId: dto.submissionId,
      status,
      currentSectionId,
      nextSection: responseNextSection,
      result: responseResult,
    };
  }

  // ============================================================================
  // Workflow Execution
  // ============================================================================

  /**
   * Execute a workflow via the orchestrator service
   */
  private async executeWorkflow(
    tenantId: string,
    workflowId: string,
    section: FormSection,
    collectedData: Record<string, unknown>,
    submission: FormFlowSubmission
  ): Promise<{
    decision: WorkflowResult;
    verificationId?: string;
    responseData?: Record<string, unknown>;
    decisionDetails?: {
      riskScore?: number;
      reasons?: string[];
      riskLevel?: string;
    };
  }> {
    // Build workflow input from field mappings
    const workflowInput: Record<string, unknown> = {};

    if (section.onComplete?.inputMappings) {
      for (const mapping of section.onComplete.inputMappings) {
        const value = this.resolveFieldValue(mapping.source, collectedData, submission);
        if (value !== undefined) {
          workflowInput[mapping.target] = value;
        }
      }
    }

    this.logger.debug({
      message: 'Executing workflow',
      workflowId,
      input: workflowInput,
      tenantId,
    });

    try {
      const response = await axios.post(
        `${this.orchestratorUrl}/api/v1/orchestrator/execute-v2`,
        {
          workflowId,
          subject: {
            type: 'business', // Default type for form flow submissions
            ...workflowInput,
          },
          metadata: {
            source: 'form_flow',
            formFlowId: submission.formFlowId,
            submissionId: submission.id,
            sectionId: section.id,
          },
        },
        {
          headers: {
            'x-tenant-id': tenantId,
            'Content-Type': 'application/json',
          },
          timeout: 60000, // 60 second timeout
        }
      );

      const result = response.data;

      // API Gateway wraps responses in { success, data, meta }
      // Unwrap to get the actual orchestrator response
      const payload = result.data || result;

      // DEBUG: Log the unwrapped payload structure
      this.logger.debug({
        message: 'Orchestrator raw response',
        workflowId,
        wasWrapped: !!result.data,
        hasVerification: !!payload.verification,
        hasDecision: !!payload.decision,
        verificationId: payload.verification?.id,
        decisionType: typeof payload.decision,
        decisionValue: payload.decision,
        topLevelKeys: Object.keys(payload),
      });

      // Extract the actual decision string from nested structure
      // Orchestrator returns: { verification: {...}, decision: { decision: 'string', reasons: [...], ... } }
      const actualDecision = payload.decision?.decision || payload.verification?.finalDecision;

      this.logger.debug({
        message: 'Workflow execution completed',
        workflowId,
        actualDecision,
        mappedFrom: payload.decision?.decision ? 'decision.decision' : 'verification.finalDecision',
        verificationId: payload.verification?.id,
        riskScore: payload.decision?.riskScore,
      });

      // Map orchestrator decision to form flow result
      let decision: WorkflowResult = 'verified';
      if (actualDecision === 'deny' || actualDecision === 'denied') {
        decision = 'denied';
      } else if (actualDecision === 'review' || actualDecision === 'manual_review' || actualDecision === 'review_required') {
        decision = 'review';
      } else if (actualDecision === 'approved' || actualDecision === 'continue') {
        decision = 'verified';
      }
      // Note: If actualDecision is undefined/null, defaults to 'verified' (existing behavior)

      // Collect all step data for field mapping
      // The orchestrator returns 'checks' array, each check has 'resultData'
      const responseData: Record<string, unknown> = {};
      if (payload.checks) {
        for (const check of payload.checks) {
          if (check.resultData) {
            // Flatten check data with step prefix for rule paths
            for (const [key, value] of Object.entries(check.resultData)) {
              // Store with step.data. prefix to match rule field paths
              responseData[`step.data.${key}`] = value;
              responseData[`step.${check.stepId}.${key}`] = value;
              // Also store without prefix for simpler access
              responseData[key] = value;
            }
            // Store the whole resultData as 'data' for nested access
            responseData['data'] = check.resultData;
          }
        }
      }
      // Also try legacy 'steps' format for backwards compatibility
      if (payload.steps) {
        for (const step of payload.steps) {
          if (step.data) {
            for (const [key, value] of Object.entries(step.data)) {
              responseData[`step.data.${key}`] = value;
              responseData[`step.${step.stepId}.${key}`] = value;
              responseData[key] = value;
            }
            responseData['data'] = step.data;
          }
        }
      }

      return {
        decision,
        verificationId: payload.verification?.id,
        responseData,
        // Include additional details for visibility
        decisionDetails: {
          riskScore: payload.decision?.riskScore,
          reasons: payload.decision?.reasons || [],
          riskLevel: payload.decision?.riskLevel,
        },
      };
    } catch (error: any) {
      this.logger.error({
        message: 'Workflow execution failed',
        workflowId,
        error: error.message,
        response: error.response?.data,
      });

      // Return error result
      return {
        decision: 'error',
      };
    }
  }

  // ============================================================================
  // Field Value Resolution
  // ============================================================================

  /**
   * Resolve a field value from collected data or workflow response
   */
  private resolveFieldValue(
    source: string,
    collectedData: Record<string, unknown>,
    submission: FormFlowSubmission
  ): unknown {
    // Check if it's a direct field reference
    if (collectedData[source] !== undefined) {
      return collectedData[source];
    }

    // Check if it's a section.fieldName reference
    if (source.includes('.')) {
      const [sectionId, ...pathParts] = source.split('.');
      const workflowData = collectedData[`_workflow_${sectionId}`];
      if (workflowData && typeof workflowData === 'object') {
        return this.getNestedValue(workflowData as Record<string, unknown>, pathParts.join('.'));
      }
    }

    return undefined;
  }

  /**
   * Get nested value from object using dot notation path
   */
  private getNestedValue(obj: Record<string, unknown>, path: string): unknown {
    const parts = path.split('.');
    let current: unknown = obj;

    for (const part of parts) {
      if (current === null || current === undefined) {
        return undefined;
      }
      if (typeof current === 'object') {
        // Handle array access like "managers[0].name"
        const arrayMatch = part.match(/^(\w+)\[(\d+)\]$/);
        if (arrayMatch) {
          const [, arrayName, index] = arrayMatch;
          const arr = (current as Record<string, unknown>)[arrayName];
          if (Array.isArray(arr)) {
            current = arr[parseInt(index, 10)];
          } else {
            return undefined;
          }
        } else {
          current = (current as Record<string, unknown>)[part];
        }
      } else {
        return undefined;
      }
    }

    return current;
  }

  // ============================================================================
  // Silent Section Auto-Completion
  // ============================================================================

  /**
   * Auto-complete silent sections after pipeline execution and decision evaluation.
   * Maps enrichment data to verification-results fields and stamps the decision section.
   */
  private autoCompleteSilentSections(
    formFlow: FormFlow,
    sectionStates: Record<string, any>,
    collectedData: Record<string, unknown>,
  ): void {
    const dataContext = collectedData['_dataContext'] as Record<string, unknown> | undefined;
    const pipelineAudit = collectedData['_pipelineAudit'] as Record<string, unknown> | undefined;

    if (!dataContext && !pipelineAudit) return;

    for (const section of formFlow.sections) {
      if (section.sectionType !== 'silent') continue;
      if (sectionStates[section.id]?.status === 'completed') continue;

      const triggerType = section.trigger?.type;

      if (triggerType === 'on_workflow_result' && dataContext) {
        // Verification-results section: resolve each field from the data context
        const resolvedData: Record<string, unknown> = {};
        if (section.fields) {
          for (const field of section.fields) {
            if (field.source?.type === 'workflow_response' && field.source.fieldPath) {
              const value = this.getNestedValue(dataContext as Record<string, unknown>, field.source.fieldPath);
              if (value !== undefined) {
                resolvedData[field.name] = value;
              }
            }
          }
        }

        sectionStates[section.id] = {
          status: 'completed',
          data: resolvedData,
        };

        this.logger.debug({
          message: 'Auto-completed silent verification section',
          sectionId: section.id,
          fieldsResolved: Object.keys(resolvedData).length,
          totalFields: section.fields?.length || 0,
        });

      } else if (triggerType === 'on_rule_action' && pipelineAudit) {
        // Decision section: extract final decision info
        const finalDecision = (pipelineAudit as any).finalDecision;
        sectionStates[section.id] = {
          status: 'completed',
          data: finalDecision ? {
            decision: finalDecision.type,
            message: finalDecision.message,
            matchedRuleName: finalDecision.matchedRuleName,
            executedAt: (pipelineAudit as any).executedAt,
          } : {},
        };

        this.logger.debug({
          message: 'Auto-completed silent decision section',
          sectionId: section.id,
          decision: finalDecision?.type,
        });
      }
    }
  }

  // ============================================================================
  // Section Navigation
  // ============================================================================

  /**
   * Determine the next section based on workflow result and branch configuration
   */
  private determineNextSection(
    formFlow: FormFlow,
    currentSection: FormSection,
    workflowResult?: WorkflowResult
  ): { type: 'section' | 'success' | 'failure' | 'pending'; section?: FormSection } | null {
    const branches = currentSection.branches;

    if (!branches) {
      // No branches defined - check for default next section by order
      const nextByOrder = formFlow.sections.find(s => s.order > currentSection.order);
      if (nextByOrder) {
        return { type: 'section', section: nextByOrder };
      }
      return { type: 'success' };
    }

    // Select branch based on workflow result
    let branch;
    switch (workflowResult) {
      case 'verified':
        branch = branches.onVerified;
        break;
      case 'denied':
        branch = branches.onDenied;
        break;
      case 'review':
        branch = branches.onReview;
        break;
      case 'error':
        branch = branches.onError;
        break;
      default:
        // No workflow result - follow onVerified or default to next section
        branch = branches.onVerified;
    }

    if (!branch) {
      // No branch for this result - default to success
      return { type: 'success' };
    }

    switch (branch.type) {
      case 'section':
        const targetSection = formFlow.sections.find(s => s.id === branch.sectionId);
        if (targetSection) {
          return { type: 'section', section: targetSection };
        }
        return { type: 'success' };
      case 'success':
        return { type: 'success' };
      case 'failure':
        return { type: 'failure' };
      case 'pending':
        return { type: 'pending' };
      case 'case':
        /** @todo Implement case creation — should open a review case in the case management system. */
        return { type: 'pending' };
      default:
        return { type: 'success' };
    }
  }

  // ============================================================================
  // Field Preparation
  // ============================================================================

  /**
   * Prepare auto-filled data for a silent section
   */
  private prepareAutoFilledData(
    section: FormSection,
    collectedData: Record<string, unknown>
  ): Record<string, unknown> {
    const autoFilledData: Record<string, unknown> = {};

    this.logger.debug({
      message: 'Preparing auto-filled data for silent section',
      sectionId: section.id,
      sectionName: section.name,
      fieldCount: section.fields.length,
    });

    for (const field of section.fields) {
      if (field.source.type === 'workflow_response' && field.source.sectionId && field.source.fieldPath) {
        const workflowData = collectedData[`_workflow_${field.source.sectionId}`];

        this.logger.debug({
          message: 'Resolving workflow response field',
          fieldName: field.name,
          sectionId: field.source.sectionId,
          fieldPath: field.source.fieldPath,
          hasWorkflowData: !!workflowData,
          workflowDataKeys: workflowData ? Object.keys(workflowData as object).slice(0, 10) : [],
        });

        if (workflowData && typeof workflowData === 'object') {
          let value = this.getNestedValue(workflowData as Record<string, unknown>, field.source.fieldPath);

          // If not found with full path, try without "step.data." prefix
          if (value === undefined && field.source.fieldPath.startsWith('step.data.')) {
            const shortPath = field.source.fieldPath.replace('step.data.', '');
            value = this.getNestedValue(workflowData as Record<string, unknown>, shortPath);
          }

          // If still not found, try using the flattened key directly
          if (value === undefined) {
            value = (workflowData as Record<string, unknown>)[field.source.fieldPath];
          }

          if (value !== undefined) {
            autoFilledData[field.name] = value;
            this.logger.debug({
              message: 'Auto-filled field value',
              fieldName: field.name,
              value,
            });
          } else {
            this.logger.warn({
              message: 'Could not resolve workflow response field',
              fieldName: field.name,
              fieldPath: field.source.fieldPath,
              availableKeys: Object.keys(workflowData as object),
            });
          }
        }
      } else if (field.source.type === 'static' && field.source.staticValue !== undefined) {
        autoFilledData[field.name] = field.source.staticValue;
      } else if (collectedData[field.name] !== undefined) {
        // Use existing collected data
        autoFilledData[field.name] = collectedData[field.name];
      }
    }

    this.logger.debug({
      message: 'Auto-filled data prepared',
      sectionId: section.id,
      autoFilledData,
    });

    return autoFilledData;
  }

  /**
   * Prepare fields for display with any pre-populated values
   */
  private prepareFieldsForDisplay(
    section: FormSection,
    collectedData: Record<string, unknown>
  ): FormFlowField[] {
    return section.fields
      .filter(f => f.visible)
      .map(field => {
        const preparedField = { ...field };

        // Set default value from workflow response if configured
        if (field.source.type === 'workflow_response' && field.source.sectionId && field.source.fieldPath) {
          const workflowData = collectedData[`_workflow_${field.source.sectionId}`];
          if (workflowData && typeof workflowData === 'object') {
            const value = this.getNestedValue(workflowData as Record<string, unknown>, field.source.fieldPath);
            if (value !== undefined) {
              (preparedField as any).defaultValue = value;
            }
          }
        }

        return preparedField;
      });
  }

  // ============================================================================
  // Public Form Access - Tenant ID is derived from slug lookup
  // ============================================================================

  /**
   * Look up tenant ID and form flow ID from the global slug registry
   */
  private async lookupSlug(slug: string): Promise<{ tenantId: string; formFlowId: string }> {
    const result = await prisma.$queryRawUnsafe<Array<{ tenant_id: string; form_flow_id: string }>>(`
      SELECT tenant_id, form_flow_id FROM public.form_flow_slugs WHERE slug = $1
    `, slug);

    if (result.length === 0) {
      throw new NotFoundException(`Form flow with slug '${slug}' not found`);
    }

    return {
      tenantId: result[0].tenant_id,
      formFlowId: result[0].form_flow_id,
    };
  }

  /**
   * Start a submission by form slug (for public access)
   * Tenant ID is derived from slug lookup - NO AUTH REQUIRED
   */
  async startSubmissionBySlug(slug: string): Promise<{
    submission: FormFlowSubmission;
    formFlow: Pick<FormFlow, 'name' | 'description' | 'settings'>;
    initialSection: {
      id: string;
      name: string;
      description?: string;
      fields: FormFlowField[];
    };
  }> {
    // Look up tenant ID from global slug registry
    const { tenantId, formFlowId } = await this.lookupSlug(slug);

    // Use the public form flow lookup that returns published forms only
    const formFlow = await this.formFlowService.getPublicFormFlowBySlug(slug);
    const submission = await this.startSubmission(tenantId, formFlow.id);

    const initialSection = formFlow.sections.find(s => s.trigger.type === 'initial');
    if (!initialSection) {
      throw new BadRequestException('Form flow has no initial section');
    }

    return {
      submission,
      formFlow: {
        name: formFlow.name,
        description: formFlow.description,
        settings: formFlow.settings,
      },
      initialSection: {
        id: initialSection.id,
        name: initialSection.name,
        description: initialSection.description,
        fields: initialSection.fields.filter(f => f.visible),
      },
    };
  }

  /**
   * Get submission status for public display
   */
  async getSubmissionStatus(tenantId: string, submissionId: string): Promise<{
    status: SubmissionStatus;
    currentSection?: {
      id: string;
      name: string;
      fields: FormFlowField[];
    };
    result?: {
      decision: 'verified' | 'denied' | 'review';
      message?: string;
    };
  }> {
    const submission = await this.getSubmission(tenantId, submissionId);
    const formFlow = await this.formFlowService.getFormFlow(tenantId, submission.formFlowId);

    if (submission.status === 'completed') {
      return {
        status: 'completed',
        result: {
          decision: 'verified',
          message: formFlow.settings.successMessage,
        },
      };
    }

    if (submission.status === 'failed') {
      return {
        status: 'failed',
        result: {
          decision: 'denied',
          message: formFlow.settings.failureMessage,
        },
      };
    }

    if (submission.status === 'pending_review') {
      return {
        status: 'pending_review',
        result: {
          decision: 'review',
          message: formFlow.settings.pendingMessage,
        },
      };
    }

    // In progress - return current section
    const currentSection = formFlow.sections.find(s => s.id === submission.currentSectionId);
    if (currentSection) {
      return {
        status: 'in_progress',
        currentSection: {
          id: currentSection.id,
          name: currentSection.name,
          fields: this.prepareFieldsForDisplay(currentSection, submission.collectedData),
        },
      };
    }

    return { status: submission.status };
  }
}

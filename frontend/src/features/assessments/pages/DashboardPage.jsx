import React from 'react';
import {
  motion as Motion,
  AnimatePresence,
  useReducedMotion,
} from 'framer-motion';

import {
  Sparkles,
  AlertTriangle,
  ArrowLeft,
  Plus,
  Minus,
  RefreshCw,
  FileText,
  CheckCircle2,
  BookOpen,
  CircleHelp,
  Loader2,
  Trash2,
} from 'lucide-react';

import { BLOOMS_LEVELS } from '../../../shared/constants/blooms';
import FileUpload from '../components/FileUpload';
import AssessmentView from '../components/AssessmentView';

const explanations = {
  remember: 'Recall facts, terms and basic information.',
  understand: 'Explain concepts and interpret information.',
  apply: 'Use knowledge to solve problems.',
  analyze: 'Break information into parts and examine relationships.',
  evaluate: 'Judge ideas using evidence and criteria.',
  create: 'Develop something new using acquired knowledge.',
};

function CountControl({ label, value, onChange, min = 0 }) {
  return (
    <div
      className="assessment-count-control"
      aria-label={`${label}: ${value}`}
    >
      <button
        type="button"
        aria-label={`Decrease ${label}`}
        disabled={value <= min}
        onClick={() => onChange(-1)}
      >
        <Minus size={15} />
      </button>

      <output aria-live="polite">{value}</output>

      <button
        type="button"
        aria-label={`Increase ${label}`}
        onClick={() => onChange(1)}
      >
        <Plus size={15} />
      </button>
    </div>
  );
}

function ModuleCard({
  module,
  index,
  availableChapters,
  canRemove,
  onRemove,
  onUpdate,
  onAdjustLevel,
  onAdjustCount,
}) {
  const total = module.mcq_count + module.subjective_count;

  const bloomTotal = Object.values(module.blooms).reduce(
    (sum, count) => sum + count,
    0,
  );

  const allocationValid = total > 0 && bloomTotal === total;

  const allocationText = allocationValid
    ? `${bloomTotal} of ${total} questions allocated`
    : bloomTotal < total
      ? `${total - bloomTotal} questions remaining`
      : `${bloomTotal - total} questions over allocated`;

  return (
    <section className="assessment-section">
      <div className="assessment-section-heading">
        <span className="assessment-step">{index + 1}</span>

        <div className="flex-1">
          <h3>Module {index + 1}</h3>
          <p>Configure questions and Bloom’s levels for this module.</p>
        </div>

        {canRemove && (
          <button
            type="button"
            onClick={() => onRemove(module.id)}
            aria-label={`Remove module ${index + 1}`}
            className="p-2 rounded-lg text-red-400 hover:bg-red-500/10"
          >
            <Trash2 size={17} />
          </button>
        )}
      </div>

      <div className="mt-5 mb-5">
        <label
          htmlFor={`module-name-${module.id}`}
          className="block mb-2 font-medium"
        >
          Module name
        </label>

        <select
  id={`module-name-${module.id}`}
  className="glass-input"
  value={module.module_name}
  onChange={event =>
    onUpdate(module.id, {
      module_name: event.target.value,
    })
  }
>
  <option value="">Select a module</option>

  {availableChapters.map(title => (
    <option key={title} value={title}>
      {title}
    </option>
  ))}
</select>
      </div>

      <div className="assessment-question-grid">
        <article className="assessment-question-card">
          <div>
            <h4>MCQs</h4>
            <p>Questions with answer options</p>
          </div>

          <CountControl
            label={`Module ${index + 1} MCQs`}
            value={module.mcq_count}
            onChange={delta =>
              onAdjustCount(module.id, 'mcq', delta)
            }
          />
        </article>

        <article className="assessment-question-card">
          <div>
            <h4>Subjective Questions</h4>
            <p>Questions with key answer points</p>
          </div>

          <CountControl
            label={`Module ${index + 1} subjective questions`}
            value={module.subjective_count}
            onChange={delta =>
              onAdjustCount(module.id, 'subjective', delta)
            }
          />
        </article>
      </div>

      <div className="assessment-total-line">
        <span>Module questions</span>
        <strong>{total}</strong>
      </div>

      <div className="mt-5">
        <h4 className="font-semibold mb-3">
          Bloom’s Taxonomy distribution
        </h4>

        <div
          className={`assessment-allocation ${allocationValid
            ? 'is-valid'
            : bloomTotal > total
              ? 'is-over'
              : 'is-under'
            }`}
          role="status"
          aria-live="polite"
        >
          {allocationValid
            ? <CheckCircle2 size={17} />
            : <AlertTriangle size={17} />}

          <strong>{allocationText}</strong>
          <span>Bloom’s total: {bloomTotal}</span>
        </div>

        <div className="assessment-bloom-list">
          {BLOOMS_LEVELS.map(level => (
            <div
              className="assessment-bloom-row"
              key={level.key}
            >
              <div className="assessment-bloom-copy">
                <h4>{level.label}</h4>
                <p>{explanations[level.key]}</p>
              </div>

              <CountControl
                label={`Module ${index + 1} ${level.label}`}
                value={module.blooms[level.key] || 0}
                onChange={delta =>
                  onAdjustLevel(module.id, level.key, delta)
                }
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function DashboardPage({
  appState,
  collectionName,
  chapterName,
  availableChapters = [],

  modules = [],
  addModule,
  removeModule,
  updateModule,
  adjustModuleLevel,
  adjustModuleQuestionCount,

  bloomsLevels,
  totalQuestions,
  mcqCount,
  subjectiveCount,
  countsMatch,

  selectedFiles,
  setSelectedFiles,
  handleFilesChange,
  handleFileUpload,
  isProcessingFile,
  uploadStatus,
  chunkingProgress,

  handleGenerate,
  handleRegenerate,
  assessmentData,
  resetAssessment,
  error,
  loadingMessage,
  saveStatus,
}) {
  const reducedMotion = useReducedMotion();

  const ready = Boolean(
    collectionName &&
    !isProcessingFile &&
    countsMatch &&
    totalQuestions > 0
  );

  return (
    <AnimatePresence mode="wait">

      {appState === 'SETUP' && (
        <Motion.div
          key="setup"
          className="assessment-page"
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.22 }}
        >
          <header className="assessment-intro">
            <span className="assessment-eyebrow">
              <Sparkles size={15} /> ASSESSMENT BUILDER
            </span>

            <h2>Create New Assessment</h2>

            <p>
              Build a module-wise assessment from your learning
              materials using AI-powered question generation.
            </p>
          </header>

          <div className="assessment-layout">

            <div className="assessment-form-column">

              {/* Learning material */}

              <section className="assessment-section">
                <div className="assessment-section-heading">
                  <span className="assessment-step">01</span>

                  <div>
                    <h3>Learning material</h3>
                    <p>
                      Upload textbooks or individual module PDFs.
                    </p>
                  </div>
                </div>

                <FileUpload
                  files={selectedFiles}
                  setFiles={setSelectedFiles}
                  onFilesChange={handleFilesChange}
                  onFileUpload={handleFileUpload}
                  isProcessing={isProcessingFile}
                  uploadStatus={uploadStatus}
                  progress={chunkingProgress}
                />

                {error && (
                  <p
                    className="assessment-upload-error"
                    role="alert"
                  >
                    {error}
                  </p>
                )}
              </section>

              {/* Module configuration */}

              <div className="assessment-section-heading mt-5">
                <span className="assessment-step">02</span>

                <div>
                  <h3>Module configuration</h3>

                  <p>
                    Choose the questions and Bloom’s distribution
                    for each module.
                  </p>
                </div>
              </div>

              {modules.map((module, index) => (
                <ModuleCard
                  key={module.id}
                  module={module}
                  index={index}
                  availableChapters={availableChapters}
                  canRemove={modules.length > 1}
                  onRemove={removeModule}
                  onUpdate={updateModule}
                  onAdjustLevel={adjustModuleLevel}
                  onAdjustCount={adjustModuleQuestionCount}
                />
              ))}

              <button
                type="button"
                onClick={addModule}
                className="pdf-add-button"
              >
                <Plus size={17} />
                Add Module
              </button>

              {/* Generate */}

              <button
                type="button"
                onClick={handleGenerate}
                disabled={!ready}
                className="assessment-generate-button"
              >
                {isProcessingFile
                  ? <Loader2 size={19} className="animate-spin" />
                  : <Sparkles size={19} />
                }

                {isProcessingFile
                  ? 'Processing PDFs…'
                  : !collectionName
                    ? 'Upload and process PDFs to continue'
                    : !countsMatch
                      ? 'Complete module names and Bloom’s allocation'
                      : 'Generate Assessment'
                }
              </button>

            </div>

            {/* Live blueprint */}

            <aside
              className="assessment-blueprint"
              aria-label="Live assessment blueprint"
            >
              <div className="assessment-blueprint-heading">
                <span>
                  <FileText size={17} />
                </span>

                <div>
                  <p>LIVE BLUEPRINT</p>
                  <h3>Your assessment</h3>
                </div>
              </div>

              <div className="assessment-blueprint-topic">
                <span>MODULES</span>

                {modules.map((module, index) => (
                  <strong
                    key={module.id}
                    className="block mt-1"
                  >
                    {module.module_name.trim() ||
                      `Module ${index + 1}`}
                  </strong>
                ))}
              </div>

              <div className="assessment-blueprint-total">
                <span>Total questions</span>
                <strong>{totalQuestions}</strong>
              </div>

              <div className="assessment-blueprint-stat-grid">
                <div>
                  <span>MCQs</span>
                  <strong>{mcqCount}</strong>
                </div>

                <div>
                  <span>Subjective</span>
                  <strong>{subjectiveCount}</strong>
                </div>
              </div>

              <div className="assessment-blueprint-levels">
                <h4>Bloom’s distribution</h4>

                {BLOOMS_LEVELS.map(level => (
                  <div key={level.key}>
                    <span>{level.label}</span>
                    <strong>
                      {bloomsLevels[level.key] || 0}
                    </strong>
                  </div>
                ))}
              </div>

              <p className="assessment-blueprint-files">
                {selectedFiles.length} PDF
                {selectedFiles.length === 1 ? '' : 's'}
                {collectionName ? ' processed and ready' : ' selected'}
              </p>
            </aside>

          </div>
        </Motion.div>
      )}

      {/* Generation progress */}

      {appState === 'GENERATING' && (
        <Motion.div
          key="generating"
          className="assessment-progress"
          initial={
            reducedMotion
              ? { opacity: 0 }
              : { opacity: 0, y: 14, scale: 0.985 }
          }
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.28 }}
        >
          <div
            className="assessment-progress-art"
            aria-hidden="true"
          >
            <span className="assessment-progress-ring assessment-progress-ring-one" />
            <span className="assessment-progress-ring assessment-progress-ring-two" />

            <span className="assessment-progress-core">
              <BookOpen size={30} />
            </span>

            <Sparkles
              className="assessment-progress-spark"
              size={19}
            />
          </div>

          <span className="assessment-eyebrow">
            <CircleHelp size={14} />
            AI ASSESSMENT BUILDER
          </span>

          <h2>Generating Your Assessment</h2>

          <p>
            EduMate is generating questions for your selected modules.
          </p>

          <p
            className="assessment-progress-status"
            role="status"
            aria-live="polite"
          >
            {loadingMessage || 'Preparing your questions…'}
          </p>
        </Motion.div>
      )}

      {/* Results */}

      {appState === 'RESULTS' && assessmentData && (
        <Motion.div
          key="results"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="w-full"
        >
          <div className="assessment-result-actions">
            <button
              type="button"
              onClick={resetAssessment}
            >
              <ArrowLeft size={16} />
              New Assessment
            </button>

            <button
              type="button"
              onClick={handleRegenerate}
            >
              <RefreshCw size={16} />
              Regenerate Questions
            </button>
          </div>

          <AssessmentView
            assessmentData={assessmentData}
            chapterName={chapterName}
            saveStatus={saveStatus}
          />
        </Motion.div>
      )}

      {/* Error */}

      {appState === 'ERROR' && (
        <Motion.div
          key="error"
          className="assessment-error"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className="assessment-error-icon">
            <AlertTriangle size={28} />
          </div>

          <h2>Something went wrong</h2>

          <p>{error || 'An unexpected error occurred.'}</p>

          <button
            type="button"
            className="btn-primary"
            onClick={resetAssessment}
          >
            Try Again
          </button>
        </Motion.div>
      )}

    </AnimatePresence>
  );
}
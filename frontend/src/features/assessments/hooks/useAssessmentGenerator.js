import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/hooks/useAuth';
import {
  uploadFile,
  pollChunkingStatus,
  generateMixedAssessment,
  pollJobStatus,
  saveAssessment,
} from '../api/assessmentsApi';
import { BLOOMS_LEVELS } from '../../../shared/constants/blooms';

const createModule = () => ({
  id: crypto.randomUUID(),
  module_name: '',
  mcq_count: 5,
  subjective_count: 5,
  blooms: {
    remember: 3,
    understand: 3,
    apply: 1,
    analyze: 1,
    evaluate: 1,
    create: 1,
  },
});

const waitForPoll = (milliseconds, signal) => new Promise(resolve => {
  if (signal?.aborted) return resolve();

  const finish = () => {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', finish);
    resolve();
  };

  const timer = window.setTimeout(finish, milliseconds);
  signal?.addEventListener('abort', finish, { once: true });
});

export function useAssessmentGenerator() {
  const { getToken } = useAuth();

  const [appState, setAppState] = useState('SETUP');
  const [collectionName, setCollectionName] = useState(null);

  const [modules, setModules] = useState(() => [createModule()]);
  const [availableChapters, setAvailableChapters] = useState([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('idle');
  const [chunkingJobId, setChunkingJobId] = useState(null);
  const [chunkingProgress, setChunkingProgress] = useState(null);

  const [assessmentData, setAssessmentData] = useState(null);
  const [error, setError] = useState(null);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [generationJobId, setGenerationJobId] = useState(null);
  const [generationStatus, setGenerationStatus] = useState('idle');
  const [saveStatus, setSaveStatus] = useState('idle');

  const uploadRequestRef = useRef(false);
  const generationRequestRef = useRef(false);
  const uploadAbortRef = useRef(null);
  const generationAbortRef = useRef(null);
  const mountedRef = useRef(false);
  const savedGenerationJobsRef = useRef(new Set());

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      uploadAbortRef.current?.abort();
      generationAbortRef.current?.abort();
    };
  }, []);

  // Module management

  const addModule = () => {
    setModules(prev => [...prev, createModule()]);
  };

  const removeModule = id => {
    setModules(prev =>
      prev.length > 1
        ? prev.filter(module => module.id !== id)
        : prev
    );
  };

  const updateModule = (id, changes) => {
    setModules(prev =>
      prev.map(module =>
        module.id === id
          ? { ...module, ...changes }
          : module
      )
    );
  };

  const adjustModuleLevel = (id, level, delta) => {
    setModules(prev =>
      prev.map(module =>
        module.id === id
          ? {
            ...module,
            blooms: {
              ...module.blooms,
              [level]: Math.max(
                0,
                (module.blooms[level] || 0) + delta
              ),
            },
          }
          : module
      )
    );
  };

  const adjustModuleQuestionCount = (id, type, delta) => {
    const key = type === 'mcq'
      ? 'mcq_count'
      : 'subjective_count';

    setModules(prev =>
      prev.map(module =>
        module.id === id
          ? {
            ...module,
            [key]: Math.max(0, module[key] + delta),
          }
          : module
      )
    );
  };

  // Assessment totals

  const mcqCount = modules.reduce(
    (sum, module) => sum + module.mcq_count,
    0
  );

  const subjectiveCount = modules.reduce(
    (sum, module) => sum + module.subjective_count,
    0
  );

  const totalQuestions = mcqCount + subjectiveCount;

  const bloomsLevels = Object.fromEntries(
    BLOOMS_LEVELS.map(({ key }) => [
      key,
      modules.reduce(
        (sum, module) => sum + (module.blooms[key] || 0),
        0
      ),
    ])
  );

  const bloomTotal = Object.values(bloomsLevels).reduce(
    (sum, count) => sum + count,
    0
  );

  const countsMatch = modules.length > 0 && modules.every(module => {
    const total = module.mcq_count + module.subjective_count;

    const allocated = Object.values(module.blooms).reduce(
      (sum, count) => sum + count,
      0
    );

    return Boolean(
      module.module_name.trim() &&
      total > 0 &&
      allocated === total
    );
  });

  const chapterName = modules
    .map(module => module.module_name.trim())
    .filter(Boolean)
    .join(', ');

  // Existing assessment templates

  const applyAssessmentTemplate = template => {
    if (
      uploadRequestRef.current ||
      generationRequestRef.current ||
      isProcessingFile
    ) return false;

    if (
      !template ||
      !Number.isInteger(template.mcqCount) ||
      !Number.isInteger(template.subjectiveCount)
    ) return false;

    const total = template.mcqCount + template.subjectiveCount;
    const allocation = template.bloomAllocation;

    if (
      template.mcqCount < 0 ||
      template.subjectiveCount < 0 ||
      total <= 0 ||
      template.totalQuestions !== total ||
      !allocation
    ) return false;

    if (
      BLOOMS_LEVELS.some(({ key }) =>
        !Number.isInteger(allocation[key]) ||
        allocation[key] < 0
      )
    ) return false;

    if (
      BLOOMS_LEVELS.reduce(
        (sum, { key }) => sum + allocation[key],
        0
      ) !== total
    ) return false;

    setModules([{
      ...createModule(),
      mcq_count: template.mcqCount,
      subjective_count: template.subjectiveCount,
      blooms: { ...allocation },
    }]);

    setError(null);
    setAppState('SETUP');

    return true;
  };

  // PDF selection

  const handleFilesChange = files => {
    if (uploadRequestRef.current || isProcessingFile) return;

    setSelectedFiles(files);
    setCollectionName(null);
    setChunkingJobId(null);
    setChunkingProgress(null);
    setError(null);
    setUploadStatus('idle');
  };

  // Poll PDF indexing

  const pollChunking = async (jobId, signal) => {
    for (let attempt = 0; attempt < 300; attempt++) {
      if (signal.aborted || !mountedRef.current) return null;

      const response = await pollChunkingStatus(
        getToken(),
        jobId,
        signal
      );

      if (signal.aborted || !mountedRef.current) return null;

      if (!response || typeof response !== 'object') {
        throw new Error('Invalid indexing status response.');
      }

      setChunkingProgress(response.progress || null);

      if (response.status === 'chunked') {
        if (
          !response.result?.stored ||
          !(response.result.chunks > 0)
        ) {
          throw new Error('No document chunks were stored.');
        }

        return response.result;
      }

      if (response.status === 'failed') {
        throw new Error(
          response.error || 'PDF indexing failed.'
        );
      }

      await waitForPoll(2000, signal);
    }

    throw new Error('PDF indexing timed out.');
  };

  // Upload PDFs

  const handleFileUpload = async files => {
    if (
      uploadRequestRef.current ||
      !Array.isArray(files) ||
      files.length === 0
    ) return;

    uploadAbortRef.current?.abort();

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    uploadRequestRef.current = true;

    setIsProcessingFile(true);
    setUploadStatus('uploading');
    setCollectionName(null);
    setChunkingJobId(null);
    setError(null);

    try {
      const response = await uploadFile(
        getToken(),
        files,
        controller.signal
      );

      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      if (
        response.status !== 'queued' ||
        !response.job_id ||
        !response.collection_name
      ) {
        throw new Error('Invalid upload response.');
      }

      setChunkingJobId(response.job_id);
      setUploadStatus('indexing');

      const result = await pollChunking(
        response.job_id,
        controller.signal
      );

      if (
        !result ||
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      if (
        result.collection_name &&
        result.collection_name !== response.collection_name
      ) {
        throw new Error('Collection mismatch.');
      }

      setCollectionName(response.collection_name);

      const chapterTitles = [
        ...new Set(
          (result.chapter_titles || [])
            .filter(title => typeof title === 'string')
            .map(title => title.trim())
            .filter(Boolean)
        ),
      ];

      if (chapterTitles.length === 0) {
        throw new Error('No chapter titles were detected.');
      }

      setAvailableChapters(chapterTitles);
      setModules([createModule()]);

      setChunkingProgress({
        stage: 'completed',
        pages_processed: result.pages_processed,
        total_pages: result.total_pages,
        percentage:
          result.total_pages &&
            result.pages_processed === result.total_pages
            ? 100
            : null,
        total_chunks: result.chunks,
        indexed_chunks: result.chunks,
      });

      setUploadStatus('ready');

    } catch (err) {
      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      setUploadStatus('failed');
      setError(
        err.response?.data?.detail ||
        err.message ||
        'Failed to upload PDFs.'
      );

      throw err;

    } finally {
      if (uploadAbortRef.current === controller) {
        uploadAbortRef.current = null;
        uploadRequestRef.current = false;

        if (mountedRef.current) {
          setIsProcessingFile(false);
        }
      }
    }
  };

  // Poll assessment generation

  const pollGeneration = async (
    jobId,
    titleSnapshot,
    settingsSnapshot,
    controller
  ) => {
    setGenerationJobId(jobId);
    setGenerationStatus('queued');

    for (let attempt = 0; attempt < 450; attempt++) {
      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      const response = await pollJobStatus(
        getToken(),
        jobId,
        controller.signal
      );

      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      if (!response || typeof response.status !== 'string') {
        throw new Error('Invalid generation status response.');
      }

      if (response.status === 'failed') {
        throw new Error(
          response.error || 'Assessment generation failed.'
        );
      }

      if (response.status === 'finished') {
        if (!Array.isArray(response.result?.modules)) {
          throw new Error(
            'Generation returned invalid module data.'
          );
        }

        setAssessmentData(response.result);
        setGenerationStatus('finished');
        setAppState('RESULTS');

        const token = getToken();

        if (
          token &&
          !savedGenerationJobsRef.current.has(jobId)
        ) {
          savedGenerationJobsRef.current.add(jobId);
          setSaveStatus('saving');

          try {
            await saveAssessment(token, {
              chapter_name: titleSnapshot,
              bloom_factors: settingsSnapshot,
              content_json: response.result,
            });

            if (
              mountedRef.current &&
              !controller.signal.aborted
            ) {
              setSaveStatus('saved');
            }

          } catch (saveError) {
            if (
              mountedRef.current &&
              !controller.signal.aborted
            ) {
              console.warn(
                'Could not save assessment:',
                saveError
              );

              setSaveStatus('failed');
            }
          }
        }

        return;
      }

      setGenerationStatus(response.status);
      await waitForPoll(2000, controller.signal);
    }

    throw new Error('Generation took longer than expected.');
  };

  // Generate or regenerate

  const runGeneration = async (regenerate = false) => {
    if (
      generationRequestRef.current ||
      !collectionName ||
      !chunkingJobId ||
      isProcessingFile ||
      !countsMatch
    ) return;

    const controller = new AbortController();

    generationAbortRef.current = controller;
    generationRequestRef.current = true;

    setError(null);
    setSaveStatus('idle');
    setGenerationStatus('starting');
    setAppState('GENERATING');

    setLoadingMessage(
      regenerate
        ? 'Generating a fresh set of questions...'
        : 'Crafting your assessment with AI...'
    );

    const modulePayload = modules.map(module => ({
      module_name: module.module_name.trim(),
      mcq_count: module.mcq_count,
      subjective_count: module.subjective_count,
      blooms: { ...module.blooms },
    }));

    const settingsSnapshot = {
      blooms: { ...bloomsLevels },
      mcq_count: mcqCount,
      subjective_count: subjectiveCount,
    };

    try {
      const response = await generateMixedAssessment({
        token: getToken(),
        sourceJobId: chunkingJobId,
        query: 'Generate questions on the main concepts of each module.',
        collectionName,
        modules: modulePayload,
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      if (
        response.status !== 'queued' ||
        !response.job_id
      ) {
        throw new Error('Generation failed to queue.');
      }

      await pollGeneration(
        response.job_id,
        chapterName,
        settingsSnapshot,
        controller
      );

    } catch (err) {
      if (
        controller.signal.aborted ||
        !mountedRef.current
      ) return;

      setGenerationStatus('failed');

      setError(
        err.response?.data?.detail ||
        err.message ||
        'Assessment generation failed.'
      );

      setAppState('ERROR');

    } finally {
      if (generationAbortRef.current === controller) {
        generationAbortRef.current = null;
        generationRequestRef.current = false;
      }
    }
  };

  const handleGenerate = event => {
    event?.preventDefault?.();
    return runGeneration();
  };

  const handleRegenerate = () => runGeneration(true);

  // Reset assessment

  const resetAssessment = () => {
    uploadAbortRef.current?.abort();
    generationAbortRef.current?.abort();

    uploadAbortRef.current = null;
    generationAbortRef.current = null;

    uploadRequestRef.current = false;
    generationRequestRef.current = false;

    setAppState('SETUP');
    setCollectionName(null);

    setModules([createModule()]);
    setAvailableChapters([]);

    setSelectedFiles([]);
    setIsProcessingFile(false);
    setUploadStatus('idle');

    setChunkingJobId(null);
    setChunkingProgress(null);

    setAssessmentData(null);
    setError(null);
    setLoadingMessage('');

    setGenerationJobId(null);
    setGenerationStatus('idle');
    setSaveStatus('idle');
  };

  return {
    appState,
    collectionName,

    modules,
    setModules,
    availableChapters,
    addModule,
    removeModule,
    updateModule,
    adjustModuleLevel,
    adjustModuleQuestionCount,

    chapterName,
    bloomsLevels,
    mcqCount,
    subjectiveCount,
    totalQuestions,
    bloomTotal,
    countsMatch,

    assessmentData,
    error,
    loadingMessage,
    isProcessingFile,
    selectedFiles,
    uploadStatus,
    chunkingJobId,
    chunkingProgress,
    generationJobId,
    generationStatus,
    saveStatus,

    setSelectedFiles,
    applyAssessmentTemplate,
    handleFilesChange,
    handleFileUpload,
    handleGenerate,
    handleRegenerate,
    resetAssessment,
  };
}
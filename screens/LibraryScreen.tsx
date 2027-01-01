import React, { useState, useEffect, useRef } from 'react';
import { Screen, Module, Vocalize, Course, StudentCourse } from '../types';
import { ADMIN_EMAILS, MODULES, VOCALIZES, DISABLE_ALL_PLAYERS, MINIMALIST_LOGO_URL, LORENA_AVATAR_URL, PIANO_CHORDS, MUSICALIZACAO_ICON_URL } from '../constants';
import { PianoChordViewer } from '../components/PianoChordViewer';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabaseClient';
import { usePlayback } from '../contexts/PlaybackContext';
import { RepertoireView } from '../components/RepertoireView';
import { RoutineView } from '../components/RoutineView';
import { VocalAnalyzer } from '../components/VocalAnalyzer';
import { praticaDoModulo } from '../components/harmonia/praticaPorModulo';
import { NIVEIS_TEORIA, nivelDoModulo, carregarEntendi, salvarEntendi, carregarLiberacoes, salvarLiberacao, tentarBuscarProgressoRemoto, tentarSincronizarEntendi, tentarBuscarLiberacoesRemotas, tentarSincronizarLiberacao, MapaEntendi, MapaLiberacoes } from '../services/teoria/trilha';

interface Props {
  onNavigate: (screen: Screen) => void;
  expandedModule: string | null;
  onExpandedModuleChange: (id: string | null) => void;
  initialScrollY: number;
  onSaveScrollY: (y: number) => void;
  activeCourseSlug: string | null;
  onActiveCourseSlugChange: (slug: string | null) => void;
  onOpenHarmonia?: (opts?: { question?: string; tool?: string }) => void;
}

export const LibraryScreen: React.FC<Props> = ({
  onNavigate,
  onPlayVocalize,
  expandedModule,
  onExpandedModuleChange,
  initialScrollY,
  onSaveScrollY,
  activeCourseSlug,
  onActiveCourseSlugChange: setActiveCourseSlug,
  onOpenHarmonia
}) => {
  const { user, updateGamification } = useAuth(); // Auth context for guest check

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTopic, setSelectedTopic] = useState<{ id: string; title: string; content?: string } | null>(null);
  const [selectedModuleId, setSelectedModuleId] = useState<string | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [userCourses, setUserCourses] = useState<StudentCourse[]>([]);

  const [activeTab, setActiveTab] = useState<'modules' | 'routine'>('modules');
  const [isSelectorOpen, setIsSelectorOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastLesson, setLastLesson] = useState<{ moduleId: string; topicId: string; title: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(0);
  const [touchStart, setTouchStart] = useState<{ x: number, y: number } | null>(null);
  const [touchEnd, setTouchEnd] = useState<{ x: number, y: number } | null>(null);

  // Mínimo em pixels para considerar um swipe
  const minSwipeDistance = 50;

  // Refs e Estados para o Checklist e Audio Inline
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [checklistState, setChecklistState] = useState<Record<string, boolean>>({});
  const [showCritiqueModal, setShowCritiqueModal] = useState(false);
  const [critiqueType, setCritiqueType] = useState<'oratoria' | 'canto'>('oratoria');
  // Trilha da Teoria Musical: Entendi por aluno e liberacao de nivel pelo professor
  const [entendi, setEntendi] = useState<MapaEntendi>({});
  const [liberacoes, setLiberacoes] = useState<MapaLiberacoes>({});
  const [alunosTeoria, setAlunosTeoria] = useState<{ id: string; name: string }[]>([]);
  const [alunoLiberacaoId, setAlunoLiberacaoId] = useState<string>('');
  const [liberacoesAluno, setLiberacoesAluno] = useState<MapaLiberacoes>({});
  const [avisoLiberacao, setAvisoLiberacao] = useState('');

  // Restore scroll position on mount with a slight delay to ensure layout stability
  // This is crucial because module expansion (CSS transitions) might affect scroll height
  React.useLayoutEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = initialScrollY;

      // Backup attempt after a short delay to account for any layout shifts
      setTimeout(() => {
        if (scrollContainerRef.current) {
          scrollContainerRef.current.scrollTop = initialScrollY;
        }
      }, 100);
    }
  }, [initialScrollY]);

  // Global handler for HTML interactions (e.g., from Theory content)
  useEffect(() => {
    // Helper to persist data
    const persistData = (key: string, value: any) => {
      const currentCheck = JSON.parse(localStorage.getItem('vocal_questionnaire_temp') || '{}');
      currentCheck[key] = value;
      localStorage.setItem('vocal_questionnaire_temp', JSON.stringify(currentCheck));
    };

    // Navigation Handler
    (window as any).handleNavigateToTopic = (topicId: string) => {
      for (const m of MODULES) {
        const t = m.topics.find(top => top.id === topicId);
        if (t) {
          handleLessonOpen(t, m.id);
          break;
        }
      }
    };

    // New Incremental Input Handler
    (window as any).updateVocalAnswer = (key: string, value: string) => {
      persistData(key, value);
    };



    // Questionnaire Selection Handler
    (window as any).selectVocalOption = (category: string, value: string, element: HTMLElement) => {
      // 1. Visual Feedback
      // Remove 'active' class from siblings
      const parent = element.parentElement;
      if (parent) {
        Array.from(parent.children).forEach((child: any) => {
          child.style.borderColor = 'rgba(255,255,255,0.05)';
          child.style.backgroundColor = 'rgba(0,0,0,0.4)';
          child.setAttribute('data-selected', 'false');
        });
      }

      // Add 'active' style to clicked
      element.style.borderColor = '#0081FF';
      element.style.backgroundColor = 'rgba(0, 129, 255, 0.2)';
      element.setAttribute('data-selected', 'true');
      element.setAttribute('data-value', value);

      // 2. Persist Selection
      persistData(category, value);
    };

    // Questionnaire Save Handler
    (window as any).saveQuestionnaire = async () => {
      // Load persist data
      const savedData = JSON.parse(localStorage.getItem('vocal_questionnaire_temp') || '{}');

      // Check local inputs as fallback (if they are on the current screen)
      const noteLowInput = document.getElementById('note_low_input') as HTMLInputElement;
      const noteHighInput = document.getElementById('note_high_input') as HTMLInputElement;

      // If elements exist on current slide, prioritize their values and update storage
      if (noteLowInput) savedData['range_goal_low'] = noteLowInput.value;
      if (noteHighInput) savedData['range_goal_high'] = noteHighInput.value;

      const data = {
        artists: savedData.artists,
        color: savedData.color,
        texture: savedData.texture,
        register: savedData.register,
        range_goal_low: savedData.range_goal_low,
        range_goal_high: savedData.range_goal_high
      };

      if (!data.artists && !data.color && !data.texture) {
        alert('Por favor, preencha pelo menos algumas informações antes de salvar.');
        return;
      }

      try {
        const { data: { user } } = await supabase.auth.getUser();

        if (!user) {
          alert('Você precisa estar logado para salvar suas respostas.');
          return;
        }

        const { error } = await supabase
          .from('vocal_assessments')
          .insert([{
            user_id: user.id,
            ...data
          }]);

        if (error) throw error;

        // Clear temp storage after success
        localStorage.removeItem('vocal_questionnaire_temp');

        alert('Respostas salvas com sucesso! 🎉 \nO professor terá acesso a esses dados.');
      } catch (e) {
        console.error('Error saving:', e);
        alert('Erro ao salvar respostas. Tente novamente.');
      }
    };

    return () => {
      delete (window as any).handleNavigateToTopic;
      delete (window as any).updateVocalAnswer;
      delete (window as any).selectVocalOption;
      delete (window as any).saveQuestionnaire;
    };
  }, []);
  // Restore questionnaire state on slide change
  useEffect(() => {
    if (!selectedTopic) return;

    const restore = () => {
      const savedData = JSON.parse(localStorage.getItem('vocal_questionnaire_temp') || '{}');

      const setVal = (id: string, val: string) => {
        const el = document.getElementById(id) as HTMLInputElement;
        if (el && val) el.value = val;
      };

      setVal('artists_input', savedData.artists);
      setVal('note_low_input', savedData.range_goal_low);
      setVal('note_high_input', savedData.range_goal_high);

      // Restore Options Visuals (Best Effort)
      const restoreOption = (cat: string, val: string) => {
        const container = document.getElementById(`options_${cat}`);
        if (container && val) {
          const optionEl = container.querySelector(`div[onclick*="'${val}'"]`) as HTMLElement;
          if (optionEl) {
            optionEl.style.borderColor = '#0081FF';
            optionEl.style.backgroundColor = 'rgba(0, 129, 255, 0.2)';
            optionEl.setAttribute('data-selected', 'true');
            optionEl.setAttribute('data-value', val);
          }
        }
      };

      restoreOption('color', savedData.color);
      restoreOption('texture', savedData.texture);
      restoreOption('register', savedData.register);
    };

    // Small delay to ensure DOM update
    const t = setTimeout(restore, 50);
    return () => clearTimeout(t);
  }, [currentPage, selectedTopic]);

  // Save scroll position on unmount
  useEffect(() => {
    return () => {
      if (scrollContainerRef.current) {
        onSaveScrollY(scrollContainerRef.current.scrollTop);
      }
    };
  }, []);

  const { play: playGlobal, stop: stopGlobal, isPlaying, activeUrl, setPlaybackSpeed, playbackSpeed } = usePlayback();
  const [isChordFullscreen, setIsChordFullscreen] = useState(false);
  const [activeInlineBtn, setActiveInlineBtn] = useState<HTMLElement | null>(null);

  const isAdmin = user?.role === 'admin' || (user?.email && ADMIN_EMAILS.includes(user.email.toLowerCase().trim()));
  const isProfessor = isAdmin || user?.role === 'teacher';

  // Carrega Entendi e liberacoes do aluno logado, com sincronizacao preparada
  useEffect(() => {
    if (!user?.id) return;
    const topicos = MODULES.filter(m => m.courseId === 'teoria_musical').flatMap(m => m.topics.map(t => t.id));
    let legado: Record<string, boolean> = {};
    try { legado = JSON.parse(localStorage.getItem('checklist_progress') || '{}'); } catch { legado = {}; }
    setEntendi(carregarEntendi(user.id, legado, topicos));
    setLiberacoes(carregarLiberacoes(user.id));
    (async () => {
      const [remoto, libRemota] = await Promise.all([tentarBuscarProgressoRemoto(user.id), tentarBuscarLiberacoesRemotas(user.id)]);
      if (remoto && Object.keys(remoto).length > 0) {
        setEntendi(prev => { const junto = { ...prev, ...remoto }; salvarEntendi(user.id, junto); return junto; });
      }
      if (libRemota && Object.keys(libRemota).length > 0) setLiberacoes(prev => ({ ...prev, ...libRemota }));
    })();
  }, [user?.id]);

  // Lista de alunos para o painel de liberacao do professor
  useEffect(() => {
    if (!isProfessor || activeCourseSlug !== 'teoria_musical') return;
    (async () => {
      const { data } = await supabase.from('profiles').select('id, name').eq('role', 'student').eq('status', 'active').order('name');
      if (data) setAlunosTeoria(data as { id: string; name: string }[]);
    })();
  }, [isProfessor, activeCourseSlug]);

  useEffect(() => {
    if (!alunoLiberacaoId) { setLiberacoesAluno({}); return; }
    setLiberacoesAluno(carregarLiberacoes(alunoLiberacaoId));
    (async () => {
      const remota = await tentarBuscarLiberacoesRemotas(alunoLiberacaoId);
      if (remota && Object.keys(remota).length > 0) setLiberacoesAluno(prev => ({ ...prev, ...remota }));
    })();
  }, [alunoLiberacaoId]);

  const visualizerIntervalRef = useRef<number | null>(null);

  // Carrega estado salvo do checklist, cursos e vínculos ao iniciar
  useEffect(() => {
    document.title = "Academia - Academia VQC";
    const saved = localStorage.getItem('checklist_progress');
    if (saved) {
      try {
        setChecklistState(JSON.parse(saved));
      } catch (e) {
        console.error("Erro ao carregar checklist:", e);
      }
    }

    const fetchData = async () => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const [cRes, scRes] = await Promise.all([
          supabase.from('courses').select('*').eq('ativo', true),
          supabase.from('student_courses').select('*').eq('student_id', user.id)
        ]);

        if (cRes.data) {
          const priority = ['canto', 'piano', 'guitarra', 'violao', 'musicalizacao infantil'];
          const normalize = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

          const sorted = [...cRes.data].sort((a, b) => {
            const normA = normalize(a.nome || a.slug);
            const normB = normalize(b.nome || b.slug);
            const indexA = priority.indexOf(normA);
            const indexB = priority.indexOf(normB);

            if (indexA !== -1 && indexB !== -1) return indexA - indexB;
            if (indexA !== -1) return -1;
            if (indexB !== -1) return 1;
            return (a.nome || a.slug).localeCompare(b.nome || b.slug);
          });
          setCourses(sorted);
        }
        if (scRes.data) {
          setUserCourses(scRes.data);

          // Lógica de Redirecionamento Automático (Regra 1 e 2)
          const enrolled = scRes.data.filter(uc => uc.status === 'ativo');
          if (enrolled.length === 1) {
            const course = cRes.data?.find(c => c.id === enrolled[0].course_id);
            if (course) setActiveCourseSlug(course.slug);
          } else if (enrolled.length > 1) {
            // Se tiver mais de um, e nenhum selecionado, abre o seletor
            if (!activeCourseSlug) setIsSelectorOpen(true);
          }
        }
      } catch (err) {
        console.error("Erro ao carregar cursos:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchData();

    // Carregar última aula
    const last = localStorage.getItem('last_accessed_lesson');
    if (last) {
      try { setLastLesson(JSON.parse(last)); } catch (e) { }
    }
  }, [user]);

  const { preload } = usePlayback();

  // Preload audio when a module is expanded
  useEffect(() => {
    if (expandedModule) {
      const urlsToPreload = []; // Module vocalizes removed from UI

      // Also preload topics examples
      const module = MODULES.find(m => m.id === expandedModule);
      if (module) {
        module.topics.forEach(topic => {
          if (topic.content) {
            const matches = topic.content.matchAll(/data-src="([^"]+)"/g);
            for (const match of matches) {
              urlsToPreload.push(match[1]);
            }
          }
        });
      }

      if (urlsToPreload.length > 0) {
        preload(urlsToPreload);
      }
    }
  }, [expandedModule, preload]);

  // Função para limpar animações
  const stopVisualizer = () => {
    if (visualizerIntervalRef.current) {
      clearInterval(visualizerIntervalRef.current);
      visualizerIntervalRef.current = null;
    }

    // Reset UI do botão anterior
    if (activeInlineBtn) {
      const icon = activeInlineBtn.querySelector('.material-symbols-rounded');
      if (icon) {
        icon.textContent = 'play_arrow';
        icon.classList.add('ml-1');
      }

      const container = activeInlineBtn.closest('div.player-container');
      if (container) {
        const viz = container.querySelector('.audio-viz');
        if (viz) {
          viz.classList.remove('opacity-100');
          viz.classList.add('opacity-50');
          const bars = viz.querySelectorAll('div');
          bars.forEach(bar => {
            const baseHeight = bar.getAttribute('data-base-height');
            if (baseHeight) {
              bar.style.height = `${baseHeight}px`;
            } else {
              bar.style.height = '8px';
            }
          });
        }
      }
      setActiveInlineBtn(null);
    }
  };

  const stopCurrentAudio = () => {
    stopGlobal();
    stopVisualizer();
  };

  // Para o áudio apenas se um tópico estava aberto e foi fechado
  const lastTopicRef = useRef<{ title: string; content: string } | null>(null);
  useEffect(() => {
    if (lastTopicRef.current && !selectedTopic) {
      stopCurrentAudio();
    }
    if (!selectedTopic) {
      setCurrentPage(0);
    }
    lastTopicRef.current = selectedTopic;
  }, [selectedTopic]);

  // Atualiza o visual do checklist sempre que o conteúdo ou o estado mudar
  useEffect(() => {
    if (!selectedTopic || !contentRef.current) return;

    // Aguarda um ciclo para garantir que o DOM foi renderizado dentro do modal
    const timeout = setTimeout(() => {
      if (!contentRef.current) return;
      const items = contentRef.current.querySelectorAll('.checklist-item');

      items.forEach(item => {
        const id = item.getAttribute('data-id');
        const box = item.querySelector('.checkbox-box');
        const icon = item.querySelector('.check-icon');

        if (id && checklistState[id]) {
          // Estilo MARCADO
          if (box) {
            box.classList.remove('border-gray-600', 'bg-[#1A202C]');
            box.classList.add('bg-[#0081FF]', 'border-[#0081FF]');
          }
          if (icon) {
            icon.classList.remove('opacity-0', 'scale-0');
            icon.classList.add('opacity-100', 'scale-100');
          }
          item.classList.add('bg-[#0081FF]/5');
        } else {
          // Estilo DESMARCADO
          if (box) {
            box.classList.add('border-gray-600', 'bg-[#1A202C]');
            box.classList.remove('bg-[#0081FF]', 'border-[#0081FF]');
          }
          if (icon) {
            icon.classList.add('opacity-0', 'scale-0');
            icon.classList.remove('opacity-100', 'scale-100');
          }
          item.classList.remove('bg-[#0081FF]/5');
        }
      });
    }, 50);

    return () => clearTimeout(timeout);
  }, [selectedTopic, checklistState]);

  const handleInlinePlay = async (url: string, btn: HTMLElement) => {
    if (DISABLE_ALL_PLAYERS && !isAdmin) {
      alert("Ativo para assinantes");
      return;
    }
    // Se clicou no mesmo botão que estava tocando, apenas para
    if (activeUrl === url && isPlaying) {
      stopCurrentAudio();
      return;
    }

    // Para qualquer áudio anterior e reseta visualizer
    stopVisualizer();
    setActiveInlineBtn(btn);

    // 1. Toca o áudio usando o contexto global
    playGlobal(url, {
      onEnded: () => {
        stopVisualizer();
      }
    });

    // Inicia Animação do Visualizer
    const container = btn.closest('div.player-container');
    if (container) {
      const viz = container.querySelector('.audio-viz');
      if (viz) {
        viz.classList.remove('opacity-50');
        viz.classList.add('opacity-100');

        const bars = viz.querySelectorAll('div');

        // Intervalo para animar as barras respeitando a proporção base
        visualizerIntervalRef.current = window.setInterval(() => {
          bars.forEach(bar => {
            const baseHeight = parseInt(bar.getAttribute('data-base-height') || '10');
            // Escala aleatória entre 0.5x e 1.5x da altura base
            const randomScale = 0.5 + Math.random();
            const h = Math.max(4, Math.min(32, baseHeight * randomScale));
            bar.style.height = `${h}px`;
          });
        }, 80);
      }
    }

    // Atualiza UI do botão clicado para "Stop"
    const icon = btn.querySelector('.material-symbols-rounded');
    if (icon) {
      icon.textContent = 'stop';
      icon.classList.remove('ml-1'); // Remove ajuste de margem do play
    }
  };

  const handleContentClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;

    // 1. Lógica do Checklist
    const checklistItem = target.closest('.checklist-item');
    if (checklistItem) {
      const id = checklistItem.getAttribute('data-id');
      if (id) {
        const isNowCompleted = !checklistState[id];
        const newState = { ...checklistState, [id]: isNowCompleted };
        setChecklistState(newState);
        localStorage.setItem('checklist_progress', JSON.stringify(newState));


        // Gamification: Ganho de XP ao concluir tópico
        if (isNowCompleted && user) {
          updateGamification?.(150); // 150 XP por tópico teórico concluído
        }
      }
      return;
    }

    // 2. Lógica do Botão de Exemplo (Áudio Inline)
    const playBtn = target.closest('.play-example-btn');
    if (playBtn) {
      e.preventDefault();
      const audioUrl = playBtn.getAttribute('data-src');
      if (audioUrl) {
        handleInlinePlay(audioUrl, playBtn as HTMLElement);
      }
      return;
    }

    // 3. Lógica do Botão de Concluir Prática (Gatilho da Lorena IA)
    const completeBtn = target.closest('.complete-practice-btn');
    if (completeBtn) {
      e.preventDefault();
      setCritiqueType('oratoria');
      setShowCritiqueModal(true);
      return;
    }

    // 4. Lógica do Quiz
    const quizOption = target.closest('.quiz-option');
    if (quizOption) {
      const isCorrect = quizOption.getAttribute('data-correct') === 'true';
      const allOptions = quizOption.parentElement?.querySelectorAll('.quiz-option');

      allOptions?.forEach(opt => {
        opt.classList.remove('border-[#0081FF]', 'bg-[#0081FF]/10', 'bg-gradient-to-r', 'from-[#0081FF]/20', 'to-[#0081FF]/20', 'border-[#0081FF]/50');
        opt.classList.add('opacity-50');
      });

      quizOption.classList.remove('opacity-50');
      if (isCorrect) {
        quizOption.classList.add('bg-gradient-to-r', 'from-[#0081FF]/20', 'to-[#0081FF]/20', 'border-[#0081FF]/50');
        // Feedback visual de acerto
        const icon = quizOption.querySelector('.option-icon');
        if (icon) icon.innerHTML = '<span class="material-symbols-rounded text-[#0081FF]">check_circle</span>';
      } else {
        quizOption.classList.add('border-[#FF00BC]/50', 'bg-[#FF00BC]/10');
        const icon = quizOption.querySelector('.option-icon');
        if (icon) icon.innerHTML = '<span class="material-symbols-rounded text-[#FF00BC]">cancel</span>';
      }
    }

    // 5. Lógica de Controle de Velocidade
    const speedBtn = target.closest('.speed-btn');
    if (speedBtn) {
      e.preventDefault();
      const speedStr = speedBtn.getAttribute('data-speed');
      if (speedStr) {
        setPlaybackSpeed(parseFloat(speedStr));
      }
      return;
    }

    // 6. Lógica do Botão de Iniciar Vocalize (Abre o Player Principal)
    const startVqcBtn = target.closest('.start-vocalize-btn');
    if (startVqcBtn) {
      e.preventDefault();
      const vocalizeId = startVqcBtn.getAttribute('data-id');
      if (vocalizeId) {
        const found = VOCALIZES.find(v => v.id === vocalizeId);
        if (found) {
          onPlayVocalize(found);
        }
      }
      return;
    }
  };

  const toggleModule = (id: string, isLocked: boolean) => {
    if (isLocked) {
      // Optional: show toast/alert for locked modules
      return;
    }
    onExpandedModuleChange(expandedModule === id ? null : id);
  };

  const getVocalizesForModule = (moduleId: string) => {
    return VOCALIZES.filter(v => v.moduleId === moduleId);
  };

  const activeCourse = courses.find(c => c.slug === activeCourseSlug);
  const courseModules = MODULES.filter(m => (m.courseId || 'canto') === activeCourseSlug);

  // Calcular progresso do curso
  const calculateCourseProgress = () => {
    if (courseModules.length === 0) return 0;
    let totalTopics = 0;
    let completedTopics = 0;
    courseModules.forEach(m => {
      m.topics.forEach(t => {
        totalTopics++;
        if (checklistState[t.id]) completedTopics++;
      });
    });
    return totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;
  };

  const progress = (() => {
    if (activeCourseSlug !== 'teoria_musical') return calculateCourseProgress();
    const aulas = courseModules.flatMap(m => m.topics.filter(t => t.content));
    return aulas.length ? Math.round((aulas.filter(t => entendi[t.id]?.entendi).length / aulas.length) * 100) : 0;
  })();

  const handleLessonOpen = (topic: { id: string; title: string; content?: string }, moduleId: string) => {
    const modAlvo = MODULES.find(m => m.id === moduleId);
    if (modAlvo?.courseId === 'teoria_musical' && activeCourseSlug === 'teoria_musical' && moduloBloqueadoTeoria(modAlvo)) return;
    setSelectedTopic(topic);
    setSelectedModuleId(moduleId);
    setCurrentPage(0);
    const lessonData = { moduleId, topicId: topic.id, title: topic.title };
    setLastLesson(lessonData);
    localStorage.setItem('last_accessed_lesson', JSON.stringify(lessonData));
  };


  const isTeoria = activeCourseSlug === 'teoria_musical';
  const teoriaAulas = isTeoria ? courseModules.flatMap(m => m.topics.filter(t => t.content).map(t => ({ topic: t, module: m }))) : [];
  const teoriaIndex = selectedTopic ? teoriaAulas.findIndex(a => a.topic.id === selectedTopic.id) : -1;
  const teoriaModuloAtual = selectedModuleId ? courseModules.find(m => m.id === selectedModuleId) : undefined;
  // Regras da trilha: nivel 1 aberto, seguintes com liberacao do professor.
  // Professor e admin enxergam tudo para preparar e liberar.
  const nivelLiberado = (nivelId: number) => nivelId === 1 || isProfessor || !!liberacoes[String(nivelId)]?.liberado;
  const moduloBloqueadoTeoria = (module: Module) => isTeoria && !nivelLiberado(nivelDoModulo(module.number).id);
  const statsNivel = (nivelId: number) => {
    const mods = courseModules.filter(m => nivelDoModulo(m.number).id === nivelId);
    const aulas = mods.flatMap(m => m.topics.filter(t => t.content));
    const feitas = aulas.filter(t => entendi[t.id]?.entendi).length;
    return { total: aulas.length, feitas, pct: aulas.length ? Math.round((feitas / aulas.length) * 100) : 0, completo: aulas.length > 0 && feitas === aulas.length };
  };
  const teoriaTotal = teoriaAulas.length;
  const teoriaFeitas = teoriaAulas.filter(a => entendi[a.topic.id]?.entendi).length;
  const teoriaPct = teoriaTotal ? Math.round((teoriaFeitas / teoriaTotal) * 100) : 0;
  const nivelAtual = NIVEIS_TEORIA.find(nv => nivelLiberado(nv.id) && !statsNivel(nv.id).completo)
    || [...NIVEIS_TEORIA].reverse().find(nv => nivelLiberado(nv.id)) || NIVEIS_TEORIA[0];
  const proximaAula = teoriaAulas.find(a => !entendi[a.topic.id]?.entendi && nivelLiberado(nivelDoModulo(a.module.number).id));
  const aguardandoLiberacao = !proximaAula ? NIVEIS_TEORIA.find(nv => !nivelLiberado(nv.id)) : undefined;

  const alternarEntendi = (topicId: string) => {
    if (!user?.id) return;
    const atual = entendi[topicId];
    const registro = { entendi: !atual?.entendi, em: new Date().toISOString(), xp: atual?.xp };
    const novo = { ...entendi, [topicId]: registro };
    setEntendi(novo);
    salvarEntendi(user.id, novo);
    // Mantem o checklist antigo em sincronia para os outros lugares do app
    const checklist = { ...checklistState, [topicId]: registro.entendi };
    setChecklistState(checklist);
    localStorage.setItem('checklist_progress', JSON.stringify(checklist));
    if (registro.entendi && !atual?.xp) {
      updateGamification?.(150);
      const comXp = { ...novo, [topicId]: { ...registro, xp: true } };
      setEntendi(comXp); salvarEntendi(user.id, comXp);
    }
    tentarSincronizarEntendi(user.id, topicId, registro);
  };

  const alternarLiberacao = (nivelId: number) => {
    if (!alunoLiberacaoId || !user?.id) return;
    const atual = liberacoesAluno[String(nivelId)];
    const registro = { liberado: !atual?.liberado, por: user.name || 'Professor', em: new Date().toISOString() };
    const mapa = salvarLiberacao(alunoLiberacaoId, nivelId, registro);
    setLiberacoesAluno(mapa);
    if (alunoLiberacaoId === user.id) setLiberacoes(mapa);
    tentarSincronizarLiberacao(alunoLiberacaoId, nivelId, registro, user.id);
    const aluno = alunosTeoria.find(a => a.id === alunoLiberacaoId);
    const nivel = NIVEIS_TEORIA.find(nv => nv.id === nivelId);
    setAvisoLiberacao(registro.liberado
      ? `Nível ${nivel?.nome} liberado para ${aluno?.name || 'o aluno'}.`
      : `Nível ${nivel?.nome} bloqueado para ${aluno?.name || 'o aluno'}.`);
  };

  const abrirAulaTeoria = (idx: number) => {
    const alvo = teoriaAulas[idx];
    if (!alvo || moduloBloqueadoTeoria(alvo.module)) return;
    handleLessonOpen(alvo.topic, alvo.module.id);
    onExpandedModuleChange(alvo.module.id);
    requestAnimationFrame(() => contentRef.current?.scrollTo({ top: 0 }));
  };
  const imprimirTeoria = (titulo: string, subtitulo: string, blocos: { titulo: string; html: string }[]) => {
    const corpo = blocos.map(b => `<section><h2>${b.titulo}</h2>${(b.html || '').split('<!-- slide -->').join('')}</section>`).join('');
    const doc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${titulo} - Academia Voz que Conquista</title>
<style>
@page { margin: 18mm 16mm; }
body { font-family: Arial, Helvetica, sans-serif; color: #16161f; font-size: 13pt; line-height: 1.65; }
header { display: flex; align-items: center; gap: 14px; border-bottom: 4px solid; border-image: linear-gradient(90deg,#0081FF,#6F4CE7,#FF00BC) 1; padding-bottom: 14px; margin-bottom: 22px; }
header img { width: 52px; height: 52px; object-fit: contain; }
header .marca { font-size: 11pt; letter-spacing: 2px; text-transform: uppercase; color: #555; }
h1 { font-size: 26pt; line-height: 1.2; margin: 0 0 6px; }
.sub { color: #444; margin: 0 0 24px; font-size: 13pt; }
h2 { font-size: 18pt; margin: 28px 0 10px; page-break-after: avoid; }
h3 { font-size: 15pt; margin: 20px 0 8px; page-break-after: avoid; }
p, li { font-size: 13pt; line-height: 1.65; }
div, section { background: #fff !important; color: #16161f !important; border-color: #ddd !important; box-shadow: none !important; }
p, span, strong, b, h3, h4, li, td, th { color: #16161f !important; }
table { width: 100%; border-collapse: collapse; font-size: 12pt; }
td, th { border: 1px solid #ccc; padding: 8px; }
.material-symbols-rounded { display: none !important; }
footer { margin-top: 36px; border-top: 1px solid #ddd; padding-top: 12px; text-align: center; color: #555; font-size: 10.5pt; }
footer img { width: 34px; height: 34px; object-fit: contain; }
</style></head><body>
<header><img src="${window.location.origin}/logo-vqc-simbolo.svg" alt="Academia Voz que Conquista"><div><div class="marca">Academia Voz que Conquista · Teoria Musical</div><div><b>Entenda. Toque. Conquiste.</b></div></div></header>
<h1>${titulo}</h1><p class="sub">${subtitulo}</p>
${corpo}
<footer><img src="${window.location.origin}/logo-vqc-simbolo.svg" alt=""><div>Desenvolvido por Will · <a href="https://www.instagram.com/wilsonclaudiano" target="_blank" rel="noopener noreferrer" class="font-bold text-brand-pink underline">@wilsonclaudiano</a></div><div>Versão 1.37 · Atualizado em 1 de janeiro de 2027</div></footer>
<script>window.onload = () => setTimeout(() => window.print(), 350);</` + `script></body></html>`;
    const url = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
    const janela = window.open(url, '_blank');
    if (!janela) { const a = document.createElement('a'); a.href = url; a.download = titulo.replace(/[^\wÀ-ÿ -]/g, '') + '.html'; a.click(); }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart({
      x: e.targetTouches[0].clientX,
      y: e.targetTouches[0].clientY
    });
  };

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd({
      x: e.targetTouches[0].clientX,
      y: e.targetTouches[0].clientY
    });
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart || !selectedTopic) return;

    // Use changedTouches if touchEnd wasn't set by onTouchMove
    const finalTouch = touchEnd || {
      x: e.changedTouches[0].clientX,
      y: e.changedTouches[0].clientY
    };

    const deltaX = touchStart.x - finalTouch.x;
    const deltaY = touchStart.y - finalTouch.y;

    // Garante que o swipe foi predominantemente horizontal
    if (Math.abs(deltaX) > Math.abs(deltaY) && Math.abs(deltaX) > minSwipeDistance) {
      const pianoData = PIANO_CHORDS[selectedTopic.id];
      const totalSlides = pianoData
        ? pianoData.chords.length + 1
        : (selectedTopic.content?.split('<!-- slide -->').length || 1);

      if (deltaX > 0) {
        // Swipe para a Esquerda -> Próximo
        if (currentPage < totalSlides - 1) {
          setCurrentPage(prev => prev + 1);
          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        } else if (totalSlides > 1) {
          setSelectedTopic(null);
        }
      } else {
        // Swipe para a Direita -> Anterior
        if (currentPage > 0) {
          setCurrentPage(prev => prev - 1);
          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-[#101622] flex items-center justify-center text-white">Carregando Academia...</div>;
  }

  // Se não houver curso ativo e não estiver carregando, mostra o seletor forçado
  if (!activeCourseSlug && !isSelectorOpen) {
    return (
      <div className="min-h-screen bg-[#101622] flex flex-col items-center justify-center p-8 text-center">
        <div className="w-20 h-20 rounded-full bg-white/5 flex items-center justify-center mb-6">
          <img src={MINIMALIST_LOGO_URL} className="w-12 h-12 object-contain" alt="Logo" />
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Bem-vindo à Academia</h2>
        <p className="text-gray-400 text-sm mb-8">Selecione um dos seus cursos para começar a estudar.</p>
        <button
          onClick={() => setIsSelectorOpen(true)}
          className="px-8 py-4 bg-brand-gradient rounded-2xl text-white font-bold shadow-lg"
        >
          Escolher Curso
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#101622] pb-24 flex flex-col relative">
      {/* Topic Content Modal */}
      {selectedTopic && (
        <div className={`fixed inset-0 ${isChordFullscreen ? 'z-[200]' : 'z-[60]'} bg-[#101622] flex flex-col animate-in slide-in-from-bottom duration-300 max-w-md mx-auto left-0 right-0 shadow-2xl transition-all`}>
          {selectedTopic.id === 'tool_vocal_extension' ? (
            <div className="flex-1 bg-[#101622] flex flex-col">
              <VocalAnalyzer onBack={() => setSelectedTopic(null)} />
            </div>
          ) : selectedTopic.id.startsWith('10.1') ? (
            <div className="flex-1 bg-[#101622] p-4">
              <RepertoireView onBack={() => setSelectedTopic(null)} />
            </div>
          ) : (
            <>
              {!isChordFullscreen && (
                <div className="pt-8 px-6 pb-4 bg-[#101622]/95 border-b border-white/5 flex items-center gap-3 sticky top-0">
                  <button
                    onClick={() => setSelectedTopic(null)}
                    aria-label="Fechar aula"
                    className={`${isTeoria ? 'w-12 h-12' : 'w-10 h-10'} shrink-0 rounded-full bg-white/5 flex items-center justify-center text-white hover:bg-white/10`}
                  >
                    <span className="material-symbols-rounded">close</span>
                  </button>
                  <div className="flex-1 flex flex-col justify-center min-w-0">
                    <h2 className={`${isTeoria ? 'text-xl' : 'text-lg'} font-bold text-white leading-snug`}>{selectedTopic.title}</h2>
                    {isTeoria && teoriaModuloAtual && <p className="text-sm text-gray-400 mt-0.5">Módulo {teoriaModuloAtual.number} · {teoriaModuloAtual.title} · Aula {teoriaIndex + 1} de {teoriaAulas.length}</p>}
                    {(() => {
                      const pianoData = PIANO_CHORDS[selectedTopic.id];
                      const totalSlides = pianoData
                        ? pianoData.chords.length + 1
                        : (selectedTopic.content?.split('<!-- slide -->').length || 1);

                      if (totalSlides > 1) {
                        return (
                          <div className="flex items-center gap-3 mt-1">
                            <div className="flex gap-1">
                              {Array.from({ length: totalSlides }).map((_, i) => (
                                <div
                                  key={i}
                                  className={`h-1 rounded-full transition-all duration-300 ${i === currentPage ? 'w-4 bg-[#0081FF]' : 'w-1 bg-white/20'}`}
                                />
                              ))}
                            </div>
                            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-widest whitespace-nowrap">
                              Página {currentPage + 1} de {totalSlides}
                            </span>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                  {isTeoria && (
                    <button
                      onClick={() => imprimirTeoria(selectedTopic.title, teoriaModuloAtual ? `Módulo ${teoriaModuloAtual.number} · ${teoriaModuloAtual.title}` : 'Teoria Musical', [{ titulo: selectedTopic.title, html: selectedTopic.content || '' }])}
                      aria-label="Imprimir ou salvar PDF desta aula"
                      className="shrink-0 h-12 px-4 rounded-full bg-brand-gradient text-white font-bold text-sm flex items-center gap-2 active:scale-95 transition-all"
                    >
                      <span className="material-symbols-rounded">print</span> PDF
                    </button>
                  )}
                </div>
              )}
              <div
                className="flex-1 overflow-y-auto p-6 hide-scrollbar relative touch-pan-y"
                ref={contentRef}
                onClick={handleContentClick}
                onTouchStart={(() => {
                  const pianoData = PIANO_CHORDS[selectedTopic.id];
                  const totalSlides = pianoData ? pianoData.chords.length + 1 : (selectedTopic.content?.split('<!-- slide -->').length || 1);
                  return (totalSlides > 1 && !pianoData) ? onTouchStart : undefined;
                })()}
                onTouchMove={(() => {
                  const pianoData = PIANO_CHORDS[selectedTopic.id];
                  const totalSlides = pianoData ? pianoData.chords.length + 1 : (selectedTopic.content?.split('<!-- slide -->').length || 1);
                  return (totalSlides > 1 && !pianoData) ? onTouchMove : undefined;
                })()}
                onTouchEnd={(() => {
                  const pianoData = PIANO_CHORDS[selectedTopic.id];
                  const totalSlides = pianoData ? pianoData.chords.length + 1 : (selectedTopic.content?.split('<!-- slide -->').length || 1);
                  return (totalSlides > 1 && !pianoData) ? onTouchEnd : undefined;
                })()}
              >
                <div
                  className={`prose prose-invert max-w-none animate-in fade-in duration-500 ${isTeoria ? 'teoria-leitura prose-lg' : 'prose-sm'}`}
                  key={currentPage}
                >
                  {(() => {
                    const pianoData = PIANO_CHORDS[selectedTopic.id];
                    if (pianoData) {
                      const totalChords = pianoData.chords.length;
                      if (currentPage < totalChords) {
                        return (
                          <PianoChordViewer
                            chord={pianoData.chords[currentPage]}
                            currentIndex={currentPage}
                            total={totalChords}
                            isFullscreen={isChordFullscreen}
                            onToggleFullscreen={() => setIsChordFullscreen(!isChordFullscreen)}
                            onNext={() => {
                              if (currentPage < totalChords) {
                                setCurrentPage(prev => prev + 1);
                                contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                              }
                            }}
                            onPrev={() => {
                              if (currentPage > 0) {
                                setCurrentPage(prev => prev - 1);
                                contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                              }
                            }}
                          />
                        );
                      }
                      // Regular content (printable sheet) as the last page
                      return (
                        <div className="animate-in fade-in slide-in-from-bottom duration-500 pb-12">
                          <div dangerouslySetInnerHTML={{ __html: selectedTopic.content || '' }} />
                          <div className="mt-8 flex justify-center">
                            <button
                              onClick={() => {
                                setCurrentPage(totalChords - 1);
                                contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                              }}
                              className="px-8 py-4 bg-white/5 border border-white/10 rounded-2xl text-white font-bold flex items-center gap-2 active:bg-white/10 transition-colors"
                            >
                              <span className="material-symbols-rounded">arrow_back</span>
                              Voltar para os Acordes
                            </button>
                          </div>
                        </div>
                      );
                    }

                    // Default content rendering
                    return (
                      <div dangerouslySetInnerHTML={{
                        __html: selectedTopic.content?.includes('<!-- slide -->')
                          ? selectedTopic.content.split('<!-- slide -->')[currentPage]
                          : (selectedTopic.content || '')
                      }} />
                    );
                  })()}
                </div>
                {isTeoria && (
                  <div className="mt-8 p-5 rounded-2xl bg-[#1A202C] border border-white/10">
                    <p className="text-xs font-black uppercase tracking-widest text-gray-400 mb-1">Seu avanço na trilha</p>
                    <p className="text-base text-gray-200 mb-4">{entendi[selectedTopic.id]?.entendi
                      ? 'Você marcou esta aula como entendida. Ela conta para concluir o nível.'
                      : 'Só marque quando realmente entendeu. É assim que você avança de nível com o professor.'}</p>
                    <button onClick={() => alternarEntendi(selectedTopic.id)} className={`w-full min-h-[56px] rounded-xl font-black uppercase tracking-widest text-sm flex items-center justify-center gap-2 active:scale-95 transition-all ${entendi[selectedTopic.id]?.entendi ? 'bg-[#0081FF] text-white' : 'bg-brand-gradient text-white'}`}>
                      <span className="material-symbols-rounded">{entendi[selectedTopic.id]?.entendi ? 'check_circle' : 'radio_button_unchecked'}</span>
                      {entendi[selectedTopic.id]?.entendi ? 'Entendi este assunto' : 'Entendi este assunto'}
                    </button>
                    {entendi[selectedTopic.id]?.entendi && <p className="text-sm text-gray-500 text-center mt-2">Toque de novo para desmarcar, se ainda ficou dúvida.</p>}
                  </div>
                )}
                {isTeoria && teoriaModuloAtual && onOpenHarmonia && (() => { const pr = praticaDoModulo(teoriaModuloAtual.number, teoriaModuloAtual.title); return (
                  <div className="mt-8 p-5 rounded-2xl bg-[#1A202C] border border-[#6F4CE7]/40">
                    <p className="text-xs font-black uppercase tracking-widest text-gray-400 mb-1">Agora pratique</p>
                    <p className="text-base text-gray-200 mb-4">{pr.rotulo}</p>
                    <div className="flex flex-col sm:flex-row gap-3">
                      <button onClick={() => { setSelectedTopic(null); onOpenHarmonia({ tool: pr.ferramenta }); }} className="flex-1 py-4 rounded-xl bg-brand-gradient text-white font-black uppercase tracking-widest text-sm active:scale-95 transition-all">Praticar no assistente</button>
                      <button onClick={() => { setSelectedTopic(null); onOpenHarmonia({ question: `Sobre a aula "${selectedTopic.title}": ${pr.pergunta}` }); }} className="flex-1 py-4 rounded-xl bg-white/5 border border-white/10 text-white font-black uppercase tracking-widest text-sm active:scale-95 transition-all">Perguntar ao assistente</button>
                    </div>
                  </div> ); })()}
                <div className={isTeoria ? 'h-36' : 'h-44'}></div>
              </div>

              {isTeoria && !isChordFullscreen && (
                <div className="sticky bottom-0 bg-[#101622]/97 backdrop-blur-md border-t border-white/10 px-4 pt-3" style={{ paddingBottom: 'calc(0.85rem + env(safe-area-inset-bottom))' }}>
                  <div className="flex items-stretch gap-3">
                    <button disabled={teoriaIndex <= 0} onClick={() => abrirAulaTeoria(teoriaIndex - 1)} className="flex-1 min-h-[56px] rounded-2xl bg-white/5 border border-white/10 text-white font-bold text-base flex items-center justify-center gap-1 disabled:opacity-30 active:scale-95 transition-all">
                      <span className="material-symbols-rounded">arrow_back</span> Anterior
                    </button>
                    <button onClick={() => setSelectedTopic(null)} aria-label="Fechar aula" className="w-[64px] min-h-[56px] rounded-2xl bg-white/5 border border-white/10 text-white flex items-center justify-center active:scale-95 transition-all">
                      <span className="material-symbols-rounded text-2xl">close</span>
                    </button>
                    <button disabled={teoriaIndex < 0 || teoriaIndex >= teoriaAulas.length - 1 || (teoriaAulas[teoriaIndex + 1] ? moduloBloqueadoTeoria(teoriaAulas[teoriaIndex + 1].module) : false)} onClick={() => abrirAulaTeoria(teoriaIndex + 1)} className="flex-1 min-h-[56px] rounded-2xl bg-brand-gradient text-white font-bold text-base flex items-center justify-center gap-1 disabled:opacity-30 active:scale-95 transition-all">
                      Próxima <span className="material-symbols-rounded">arrow_forward</span>
                    </button>
                  </div>
                  <p className="text-center text-sm text-gray-500 mt-2">Aula {teoriaIndex + 1} de {teoriaAulas.length}{teoriaAulas[teoriaIndex + 1] ? (moduloBloqueadoTeoria(teoriaAulas[teoriaIndex + 1].module) ? ' · A seguir: nível aguardando liberação do professor' : ` · A seguir: ${teoriaAulas[teoriaIndex + 1].topic.title}`) : ' · Última aula da trilha'}</p>
                </div>
              )}

              {/* Navigation Controls for Slideshow */}
              {(() => {
                const pianoData = PIANO_CHORDS[selectedTopic.id];
                const totalSlides = pianoData ? pianoData.chords.length + 1 : (selectedTopic.content?.split('<!-- slide -->').length || 1);
                return !isTeoria && totalSlides > 1 && !isChordFullscreen;
              })() && (
                  <div className="absolute bottom-28 left-0 right-0 px-6 flex justify-between items-center pointer-events-none">
                    <button
                      onClick={() => {
                        if (currentPage > 0) {
                          setCurrentPage(prev => prev - 1);
                          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        } else {
                          setSelectedTopic(null);
                        }
                      }}
                      className="w-14 h-14 rounded-full flex items-center justify-center transition-all pointer-events-auto shadow-lg backdrop-blur-md bg-white/10 text-white hover:bg-white/20 active:scale-95"
                    >
                      <span className="material-symbols-rounded text-3xl">arrow_back</span>
                    </button>

                    <button
                      onClick={() => {
                        const pianoData = PIANO_CHORDS[selectedTopic.id];
                        const slides = pianoData
                          ? pianoData.chords.length + 1
                          : (selectedTopic.content?.split('<!-- slide -->').length || 1);

                        if (currentPage < slides - 1) {
                          setCurrentPage(prev => prev + 1);
                          contentRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                        } else {
                          setSelectedTopic(null);
                        }
                      }}
                      className="w-14 h-14 rounded-full bg-black text-white flex items-center justify-center transition-all pointer-events-auto active:scale-95 shadow-xl"
                    >
                      <span className="material-symbols-rounded text-3xl">
                        {(() => {
                          const pianoData = PIANO_CHORDS[selectedTopic.id];
                          const totalSlides = pianoData
                            ? pianoData.chords.length + 1
                            : (selectedTopic.content?.split('<!-- slide -->').length || 1);
                          return currentPage === totalSlides - 1 ? 'check' : 'arrow_forward';
                        })()}
                      </span>
                    </button>
                  </div>
                )}
            </>
          )}
        </div>
      )}

      {/* HEADER DO CURSO (CONTEXTO FIXO) */}
      <header className="pb-4 px-6 sticky top-0 bg-[#101622]/95 backdrop-blur-md z-20 border-b border-white/5 shadow-lg" style={{ paddingTop: 'calc(2rem + env(safe-area-inset-top))' }}>
        <div className="flex justify-between items-center mb-4">
          <div className="flex items-center gap-2">
            {activeCourseSlug === 'teoria_musical' ? <img src="/logo-vqc-simbolo.svg" alt="Academia Voz que Conquista" className="w-9 h-9 object-contain" /> : <span className="text-xl">🎓</span>}
            <div>
              <h2 className="text-lg font-black text-white uppercase tracking-tighter">
                {activeCourse?.nome || 'Academia'}
              </h2>
              <div className="flex items-center gap-2">
                <div className="w-24 h-1.5 bg-white/5 rounded-full overflow-hidden">
                  <div className={`h-full transition-all duration-1000 ${activeCourseSlug === 'teoria_musical' ? 'bg-brand-gradient' : 'bg-[#0081FF]'}`} style={{ width: `${progress}%` }}></div>
                </div>
                <span className="text-[10px] font-bold text-gray-500">{progress}%</span>
              </div>
            </div>
          </div>

          <button
            onClick={() => setIsSelectorOpen(true)}
            className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-white hover:bg-white/10"
          >
            <span className="material-symbols-rounded">swap_horiz</span>
          </button>
        </div>

        {/* ABAS INTERNAS DO CURSO */}
        <div className="flex gap-2 p-1 bg-black/20 rounded-xl">
          <button
            onClick={() => setActiveTab('modules')}
            className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'modules' ? 'bg-[#1A202C] text-white shadow-sm' : 'text-gray-500'}`}
          >
            Módulos
          </button>
          {activeCourseSlug === 'canto' ? (
            <button
              onClick={() => {
                setActiveTab('modules');
                onExpandedModuleChange('m_vqc_pro');
                setTimeout(() => {
                  const el = document.getElementById('module-m_vqc_pro');
                  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 100);
              }}
              className={`flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all ${activeTab === 'routine' ? 'bg-[#1A202C] text-white shadow-sm' : 'text-gray-500'}`}
            >
              VOCALIZES VQC PRO
            </button>
          ) : lastLesson && lastLesson.moduleId && MODULES.some(m => m.id === lastLesson.moduleId && (m.courseId || 'canto') === activeCourseSlug) ? (
            <button
              onClick={() => {
                if (scrollContainerRef.current) {
                  scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              className="flex-1 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest text-[#0081FF] transition-all active:scale-95"
            >
              ÚLTIMA AULA
            </button>
          ) : null}
        </div>
      </header>

      <div
        ref={scrollContainerRef}
        className="px-6 py-6 space-y-4 overflow-y-auto hide-scrollbar flex-1"
      >
        {activeTab === 'modules' ? (
          <>
            {/* CONTINUAR DE ONDE PAREI */}
            {lastLesson && lastLesson.moduleId && MODULES.some(m => m.id === lastLesson.moduleId && (m.courseId || 'canto') === activeCourseSlug) && (
              <div
                onClick={() => {
                  const mod = MODULES.find(m => m.id === lastLesson.moduleId);
                  const top = mod?.topics.find(t => t.id === lastLesson.topicId);
                  if (top) handleLessonOpen(top, lastLesson.moduleId);
                }}
                className="bg-brand-gradient p-5 rounded-2xl shadow-[0_10px_30px_rgba(111,76,231,0.2)] mb-4 cursor-pointer active:scale-[0.98] transition-all"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[10px] font-black text-white/60 uppercase tracking-widest">AULA EM ANDAMENTO</span>
                  <span className="material-symbols-rounded text-white animate-pulse">play_circle</span>
                </div>
                <h4 className="text-white font-bold leading-tight mb-1">{lastLesson.title}</h4>
                <div className="flex items-center gap-2">
                  <div className="px-3 py-1 bg-white/20 rounded-lg text-white font-black text-[9px] uppercase tracking-widest">
                    Continuar de onde parei
                  </div>
                </div>
              </div>
            )}

            {isTeoria && (
              <div className="bg-[#1A202C] border border-white/10 p-5 rounded-2xl mb-4">
                <div className="flex items-center gap-3 mb-3">
                  <img src="/logo-vqc-simbolo.svg" alt="Academia Voz que Conquista" className="w-10 h-10 object-contain" />
                  <div className="flex-1">
                    <h4 className="text-white font-black text-lg leading-tight">Sua trilha de Teoria Musical</h4>
                    <p className="text-sm text-gray-400">Método em etapas: entenda, marque e avance de nível com o professor.</p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-black text-white leading-none">{teoriaPct}%</p>
                    <p className="text-xs text-gray-500">{teoriaFeitas} de {teoriaTotal} aulas</p>
                  </div>
                </div>
                <div className="h-3 bg-white/5 rounded-full overflow-hidden mb-4">
                  <div className="h-full bg-brand-gradient transition-all duration-700" style={{ width: `${teoriaPct}%` }}></div>
                </div>
                <div className="grid grid-cols-2 gap-3 mb-4">
                  <div className="p-3 rounded-xl bg-black/20 border border-white/5">
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Nível atual</p>
                    <p className="text-base font-bold text-white">{nivelAtual.id}. {nivelAtual.nome}</p>
                    <p className="text-sm text-gray-400">{statsNivel(nivelAtual.id).feitas} de {statsNivel(nivelAtual.id).total} aulas entendidas</p>
                  </div>
                  <div className="p-3 rounded-xl bg-black/20 border border-white/5">
                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Próxima etapa</p>
                    {proximaAula ? (<>
                      <p className="text-base font-bold text-white leading-snug">{proximaAula.topic.title}</p>
                      <p className="text-sm text-gray-400">Módulo {proximaAula.module.number} · {proximaAula.module.title}</p>
                    </>) : aguardandoLiberacao ? (<>
                      <p className="text-base font-bold text-white leading-snug">Nível {aguardandoLiberacao.nome}</p>
                      <p className="text-sm text-gray-400">Aguardando liberação do professor.</p>
                    </>) : (<>
                      <p className="text-base font-bold text-white leading-snug">Trilha concluída</p>
                      <p className="text-sm text-gray-400">Parabéns, você entendeu todas as aulas.</p>
                    </>)}
                  </div>
                </div>
                <div className="flex gap-2 mb-4">
                  {NIVEIS_TEORIA.map(nv => {
                    const st = statsNivel(nv.id);
                    const liberado = nivelLiberado(nv.id);
                    return (
                      <div key={nv.id} className="flex-1 text-center">
                        <div className={`mx-auto w-11 h-11 rounded-full flex items-center justify-center font-black text-white ${liberado ? '' : 'bg-white/5 text-gray-600'}`} style={liberado ? { background: nv.cor } : undefined}>
                          {st.completo && liberado ? <span className="material-symbols-rounded">check</span> : liberado ? nv.id : <span className="material-symbols-rounded">lock</span>}
                        </div>
                        <p className="text-xs font-bold text-gray-300 mt-1 leading-tight">{nv.nome}</p>
                        <p className="text-[11px] text-gray-500">{liberado ? `${st.feitas}/${st.total}` : 'bloqueado'}</p>
                      </div>
                    );
                  })}
                </div>
                {proximaAula && (
                  <button onClick={() => { handleLessonOpen(proximaAula.topic, proximaAula.module.id); onExpandedModuleChange(proximaAula.module.id); }} className="w-full py-4 rounded-xl bg-brand-gradient text-white font-black uppercase tracking-widest text-sm active:scale-95 transition-all">
                    Continuar: {proximaAula.topic.title}
                  </button>
                )}
                {!proximaAula && aguardandoLiberacao && (
                  <p className="text-base text-gray-300 bg-black/20 border border-white/5 rounded-xl p-4">Você concluiu o que estava liberado. Mostre ao professor que entendeu e peça a liberação do nível {aguardandoLiberacao.nome}.</p>
                )}
              </div>
            )}

            {isTeoria && isProfessor && (
              <div className="bg-[#1A202C] border border-[#FF00BC]/40 p-5 rounded-2xl mb-4">
                <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Área do professor</p>
                <h4 className="text-white font-black text-lg leading-tight mb-1">Liberar nível por aluno</h4>
                <p className="text-sm text-gray-400 mb-3">Escolha o aluno e libere cada nível conforme o aprendizado dele. Fica registrado quem liberou e quando.</p>
                <select value={alunoLiberacaoId} onChange={e => setAlunoLiberacaoId(e.target.value)} className="w-full min-h-[52px] rounded-xl bg-black/30 border border-white/10 text-white text-base px-4 mb-3">
                  <option value="">Selecione o aluno ativo</option>
                  {alunosTeoria.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                {alunoLiberacaoId && (
                  <div className="space-y-2">
                    {NIVEIS_TEORIA.map(nv => {
                      const reg = liberacoesAluno[String(nv.id)];
                      const liberado = nv.id === 1 || !!reg?.liberado;
                      return (
                        <div key={nv.id} className="flex items-center gap-3 p-3 rounded-xl bg-black/20 border border-white/5">
                          <div className="flex-1 min-w-0">
                            <p className="text-base font-bold text-white">{nv.id}. {nv.nome}</p>
                            <p className="text-sm text-gray-400">{nv.id === 1 ? 'Aberto para todos os alunos.' : reg ? `${reg.liberado ? 'Liberado' : 'Bloqueado'} por ${reg.por} em ${new Date(reg.em).toLocaleDateString('pt-BR')}` : 'Ainda não liberado.'}</p>
                          </div>
                          {nv.id > 1 && (
                            <button onClick={() => alternarLiberacao(nv.id)} className={`shrink-0 min-h-[48px] px-4 rounded-xl font-black uppercase tracking-widest text-xs active:scale-95 transition-all ${liberado ? 'bg-white/5 border border-white/10 text-white' : 'bg-brand-gradient text-white'}`}>
                              {liberado ? 'Bloquear' : 'Liberar'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
                {avisoLiberacao && <p className="text-sm text-[#0081FF] mt-3">{avisoLiberacao}</p>}
                <p className="text-xs text-gray-500 mt-3">Enquanto a tabela de liberação não é aplicada no Supabase, o registro vale neste aparelho. Depois da aplicação, passa a valer entre aparelhos sem mudar a tela.</p>
              </div>
            )}

            {activeCourseSlug === 'teoria_musical' && onOpenHarmonia && (
              <div className="bg-[#1A202C] border border-[#6F4CE7]/40 p-5 rounded-2xl mb-4">
                <div className="flex items-center gap-3 mb-2">
                  <img src="/logo-vqc-simbolo.svg" alt="Academia Voz que Conquista" className="w-10 h-10 object-contain" />
                  <div>
                    <h4 className="text-white font-black leading-tight">Assistente de Harmonia</h4>
                    <p className="text-xs"><span className="text-[#0081FF] font-bold">Entenda.</span> <span className="text-[#6F4CE7] font-bold">Toque.</span> <span className="text-[#FF00BC] font-bold">Conquiste.</span></p>
                  </div>
                </div>
                <div className="flex gap-2 mt-3">
                  <button onClick={() => onOpenHarmonia()} className="flex-1 py-3 rounded-xl bg-brand-gradient text-white text-xs font-black uppercase tracking-widest active:scale-95 transition-all">Perguntar</button>
                  <button onClick={() => onOpenHarmonia({ tool: 'campo' })} className="flex-1 py-3 rounded-xl bg-white/5 border border-white/10 text-white text-xs font-black uppercase tracking-widest active:scale-95 transition-all">Ferramentas</button>
                </div>
              </div>
            )}

            <div className="space-y-8">
              {(() => {
                const groups: Record<string, Module[]> = {};
                if (isTeoria) {
                  // Trilha em niveis, na ordem pedagogica, nada aleatorio
                  NIVEIS_TEORIA.forEach(nv => {
                    groups[`nivel-${nv.id}`] = courseModules
                      .filter(m => nivelDoModulo(m.number).id === nv.id)
                      .sort((a, b) => a.number.localeCompare(b.number));
                  });
                } else {
                  courseModules.forEach(m => {
                    const cat = m.category || 'Geral';
                    if (!groups[cat]) groups[cat] = [];
                    groups[cat].push(m);
                  });
                }

                return Object.entries(groups).map(([category, items]) => (
                  <div key={category} className="space-y-4">
                    {isTeoria ? (() => {
                      const nv = NIVEIS_TEORIA.find(n => `nivel-${n.id}` === category) || NIVEIS_TEORIA[0];
                      const st = statsNivel(nv.id);
                      const liberado = nivelLiberado(nv.id);
                      const reg = liberacoes[String(nv.id)];
                      const anterior = NIVEIS_TEORIA.find(n => n.id === nv.id - 1);
                      const stAnterior = anterior ? statsNivel(anterior.id) : null;
                      return (
                        <div className="p-5 rounded-2xl bg-[#1A202C] border" style={{ borderColor: liberado ? nv.cor + '66' : 'rgba(255,255,255,0.08)' }}>
                          <div className="flex items-center gap-3 mb-2">
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center font-black text-lg text-white shrink-0 ${liberado ? '' : 'bg-white/5 text-gray-600'}`} style={liberado ? { background: nv.cor } : undefined}>
                              {st.completo && liberado ? <span className="material-symbols-rounded">check</span> : liberado ? nv.id : <span className="material-symbols-rounded">lock</span>}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-[10px] font-black uppercase tracking-widest text-gray-500">Nível {nv.id} de {NIVEIS_TEORIA.length} · Módulos {nv.modulos[0]} a {nv.modulos[nv.modulos.length - 1]}</p>
                              <h4 className="text-xl font-black text-white leading-tight">{nv.nome}</h4>
                            </div>
                            <span className={`shrink-0 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest ${st.completo && liberado ? 'bg-[#0081FF]/20 text-[#0081FF]' : liberado ? 'bg-white/10 text-white' : 'bg-white/5 text-gray-500'}`}>
                              {st.completo && liberado ? 'Concluído' : liberado ? 'Liberado' : 'Bloqueado'}
                            </span>
                          </div>
                          <p className="text-base text-gray-300 mb-2">{nv.objetivo}</p>
                          <p className="text-sm text-gray-400 mb-1"><b className="text-gray-300">Pré-requisito:</b> {nv.preRequisito}</p>
                          <p className="text-sm text-gray-400 mb-3"><b className="text-gray-300">Ao concluir:</b> {nv.conquista}</p>
                          <div className="h-2.5 bg-white/5 rounded-full overflow-hidden mb-2">
                            <div className="h-full transition-all duration-700" style={{ width: `${st.pct}%`, background: nv.cor }}></div>
                          </div>
                          <p className="text-sm text-gray-500">{st.feitas} de {st.total} aulas entendidas neste nível.</p>
                          {!liberado && (
                            <p className="text-base text-gray-300 bg-black/20 border border-white/5 rounded-xl p-4 mt-3">
                              <span className="material-symbols-rounded align-middle mr-1">lock</span>
                              {anterior && stAnterior && !stAnterior.completo
                                ? `Para chegar aqui, conclua o nível ${anterior.nome}: faltam ${stAnterior.total - stAnterior.feitas} aula(s) para marcar como entendida. Depois, o professor libera este nível.`
                                : 'Você já concluiu o nível anterior. Peça ao professor para liberar este nível.'}
                            </p>
                          )}
                          {liberado && reg?.liberado && !isProfessor && (
                            <p className="text-sm text-gray-500 mt-2">Liberado por {reg.por} em {new Date(reg.em).toLocaleDateString('pt-BR')}.</p>
                          )}
                        </div>
                      );
                    })() : category !== 'Geral' && (
                      <div className="flex items-center gap-3 px-2">
                        <div className="h-px flex-1 bg-white/5"></div>
                        <h4 className="text-[10px] font-black text-gray-500 uppercase tracking-widest whitespace-nowrap">
                          {category}
                        </h4>
                        <div className="h-px flex-1 bg-white/5"></div>
                      </div>
                    )}

                    <div className="space-y-4">
                      {items.map((module, mIndex) => {
                        const globalIndex = courseModules.indexOf(module);
                        const isActive = expandedModule === module.id;
                        const isTrial = user?.status === 'trial';
                        const isLocked = (isTrial && globalIndex > 0) || moduloBloqueadoTeoria(module);

                        // Calcular status do módulo
                        const moduleTopics = isTeoria ? module.topics.filter(t => t.content) : module.topics;
                        const completedCount = moduleTopics.filter(t => isTeoria ? entendi[t.id]?.entendi : checklistState[t.id]).length;
                        const status = completedCount === 0 ? 'not_started' : (completedCount === moduleTopics.length ? 'completed' : 'in_progress');

                        return (
                          <div
                            key={module.id}
                            id={`module-${module.id}`}
                            className={`rounded-2xl border transition-all duration-300 overflow-hidden ${isActive
                              ? 'bg-[#1A202C] border-[#6F4CE7]/50 shadow-[0_0_30px_rgba(111,76,231,0.1)]'
                              : (isLocked ? 'bg-[#1A202C]/30 border-white/5 opacity-70' : 'bg-[#1A202C]/50 border-white/5')
                              }`}
                          >
                            <button
                              onClick={() => toggleModule(module.id, isLocked)}
                              className="w-full flex items-start p-5 text-left relative"
                            >
                              <div className={`mr-4 w-12 h-12 rounded-xl flex items-center justify-center shrink-0 font-bold text-lg transition-colors ${isActive ? 'bg-brand-gradient text-white' : (status === 'completed' ? 'bg-[#0081FF]/20 text-[#0081FF]' : 'bg-white/5 text-gray-500')
                                }`}>
                                {isLocked ? (
                                  <span className="material-symbols-rounded text-xl">lock</span>
                                ) : (
                                  status === 'completed' ? (
                                    <span className="material-symbols-rounded">check</span>
                                  ) : (
                                    module.icon === 'custom_vqc_logo' ? (
                                      <img src={MINIMALIST_LOGO_URL} className="w-6 h-6 object-contain" alt="VQC" />
                                    ) : (
                                      module.icon ? (
                                        <span className="material-symbols-rounded">{module.icon}</span>
                                      ) : (
                                        module.number
                                      )
                                    )
                                  )
                                )}
                              </div>

                              <div className="flex-1">
                                <div className="flex items-center gap-2 mb-1">
                                  {status === 'in_progress' && <span className="w-1.5 h-1.5 rounded-full bg-[#0081FF] animate-pulse"></span>}
                                  <p className={`text-[9px] font-black uppercase tracking-widest ${status === 'completed' ? 'text-[#0081FF]' : (status === 'in_progress' ? 'text-[#0081FF]' : 'text-gray-600')}`}>
                                    {status === 'completed' ? 'CONCLUÍDO' : (status === 'in_progress' ? 'EM ANDAMENTO' : 'NÃO INICIADO')}
                                  </p>
                                </div>
                                <h3 className={`font-bold text-lg leading-tight mb-1 ${isActive ? 'text-white' : (isLocked ? 'text-gray-400' : 'text-gray-300')}`}>
                                  {module.title}
                                </h3>
                                <p className={`${isTeoria ? 'text-base text-gray-400' : 'text-xs text-gray-500'} line-clamp-2`}>{module.description}</p>
                                {isTeoria && <p className="text-sm text-gray-500 mt-1">{completedCount} de {moduleTopics.length} aulas entendidas{isLocked ? ' · aguardando liberação do professor' : ''}</p>}
                              </div>

                              <div className={`ml-2 mt-1 transition-transform duration-300 ${isActive ? 'rotate-180 text-[#6F4CE7]' : 'text-gray-600'}`}>
                                {isLocked ? null : <span className="material-symbols-rounded">expand_more</span>}
                              </div>
                            </button>

                            <div className={`transition-all duration-500 ease-in-out ${isActive ? 'max-h-[1000px] opacity-100' : 'max-h-0 opacity-0'}`}>
                              <div className="px-5 pb-5 pt-0">
                                <div className="mb-6 pl-4 border-l border-white/10 space-y-3">
                                  {module.topics.map(topic => (
                                    <div
                                      key={topic.id}
                                      className={`relative ${isTeoria ? 'p-4 min-h-[64px]' : 'p-2'} rounded-lg transition-colors flex items-center justify-between ${topic.content || topic.id.startsWith('10.1') || topic.id === 'tool_vocal_extension' ? 'active:bg-white/5 cursor-pointer' : ''}`}
                                      onClick={() => {
                                        if (topic.content || topic.id.startsWith('10.1') || topic.id === 'tool_vocal_extension') {
                                          handleLessonOpen(topic, module.id);
                                        }
                                      }}
                                    >
                                      <div className="flex-1">
                                        <p className={`${isTeoria ? 'text-base' : 'text-sm'} font-semibold ${(isTeoria ? entendi[topic.id]?.entendi : checklistState[topic.id]) ? 'text-gray-500 line-through' : (topic.content || topic.id.startsWith('10.1') || topic.id === 'tool_vocal_extension' ? 'text-[#0081FF]' : 'text-white')}`}>
                                          {topic.title}
                                        </p>
                                        <p className={`${isTeoria ? 'text-sm text-gray-400' : 'text-[10px] text-gray-600'}`}>{topic.description}</p>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        {isTeoria && topic.content ? (
                                          <button
                                            aria-label={entendi[topic.id]?.entendi ? 'Desmarcar entendido' : 'Marcar como entendido'}
                                            onClick={(e) => { e.stopPropagation(); alternarEntendi(topic.id); }}
                                            className={`shrink-0 min-h-[44px] px-3 rounded-full text-xs font-black uppercase tracking-wide flex items-center gap-1 active:scale-95 transition-all ${entendi[topic.id]?.entendi ? 'bg-[#0081FF] text-white' : 'bg-white/5 border border-white/15 text-gray-300'}`}
                                          >
                                            <span className="material-symbols-rounded text-base">{entendi[topic.id]?.entendi ? 'check_circle' : 'radio_button_unchecked'}</span>
                                            {entendi[topic.id]?.entendi ? 'Entendi' : 'Entendi?'}
                                          </button>
                                        ) : checklistState[topic.id] && <span className="material-symbols-rounded text-[#0081FF] text-sm">check_circle</span>}
                                        {(topic.content || topic.id.startsWith('10.1') || topic.id === 'tool_vocal_extension') && (
                                          <span className="material-symbols-rounded text-gray-600 text-sm">
                                            {topic.id.startsWith('10.1') ? 'play_circle' : (topic.id === 'tool_vocal_extension' ? 'mic' : 'article')}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                                {activeCourseSlug === 'teoria_musical' && onOpenHarmonia && (() => { const pr = praticaDoModulo(module.number, module.title); return (
                                  <div className="mt-4 p-4 rounded-xl bg-black/20 border border-white/5">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-gray-500 mb-1">Praticar agora</p>
                                    <p className="text-base text-gray-300 mb-3">{pr.rotulo}</p>
                                    <div className="flex gap-2">
                                      <button onClick={() => onOpenHarmonia({ tool: pr.ferramenta })} className="flex-1 py-3.5 rounded-lg bg-brand-gradient text-white text-xs font-black uppercase tracking-widest active:scale-95 transition-all">Praticar</button>
                                      <button onClick={() => onOpenHarmonia({ question: pr.pergunta })} className="flex-1 py-3.5 rounded-lg bg-white/5 border border-white/10 text-white text-xs font-black uppercase tracking-widest active:scale-95 transition-all">Perguntar ao assistente</button>
                                    </div>
                                    <button onClick={() => imprimirTeoria(`Módulo ${module.number} · ${module.title}`, module.description, module.topics.filter(t => t.content).map(t => ({ titulo: t.title, html: t.content || '' })))} className="mt-3 w-full py-3.5 rounded-lg bg-white/5 border border-white/10 text-white text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 active:scale-95 transition-all">
                                      <span className="material-symbols-rounded text-base">print</span> Imprimir / PDF do módulo
                                    </button>
                                  </div> ); })()}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>
            {activeCourseSlug === 'teoria_musical' && (
              <div className="pt-6 pb-2 text-center">
                <img src="/logo-vqc-simbolo.svg" alt="Academia Voz que Conquista" className="w-8 h-8 object-contain mx-auto mb-2" />
                <p className="text-[11px] text-gray-500">Desenvolvido por Will · <a href="https://www.instagram.com/wilsonclaudiano" target="_blank" rel="noopener noreferrer" className="font-bold text-brand-pink underline">@wilsonclaudiano</a></p>
                <p className="text-[11px] text-gray-600">Versão 1.37 · Atualizado em 1 de janeiro de 2027</p>
              </div>
            )}
          </>
        ) : (
          <RoutineView onNavigate={onNavigate} />
        )}
        <div className="h-4"></div>
      </div>

      {/* SELETOR DE CURSOS (BOTTOM SHEET) */}
      {isSelectorOpen && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex flex-col justify-end animate-in fade-in duration-300">
          <div
            className="w-full max-w-md mx-auto bg-[#1A202C] rounded-t-[2.5rem] border-t border-white/10 p-8 pb-32 shadow-[0_-20px_50px_rgba(0,0,0,0.5)] animate-in slide-in-from-bottom duration-500 overflow-y-auto max-h-[80vh]"
          >
            <div className="w-12 h-1.5 bg-white/10 rounded-full mx-auto mb-8"></div>

            <div className="flex justify-between items-center mb-6">
              <div className="flex items-center gap-3">
                <img src={MINIMALIST_LOGO_URL} className="w-6 h-6 object-contain" alt="VQC Logo" />
                <h2 className="text-xl font-black text-white uppercase tracking-tighter">Escolha seu Curso</h2>
              </div>
              <button
                onClick={() => setIsSelectorOpen(false)}
                className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-gray-400"
              >
                <span className="material-symbols-rounded">close</span>
              </button>
            </div>

            <div className="space-y-4">
              {courses.map(course => {
                const isAdminOrTeacher = user?.role === 'admin' || user?.role === 'teacher';
                const isGuest = user?.id === 'guest' || user?.status === 'trial';
                const isEnrolled = userCourses.some(uc => uc.course_id === course.id && uc.status === 'ativo') || isAdminOrTeacher || isGuest;
                const isActive = activeCourseSlug === course.slug;

                return (
                  <div
                    key={course.id}
                    onClick={() => {
                      if (isEnrolled) {
                        setActiveCourseSlug(course.slug);
                        setIsSelectorOpen(false);
                      }
                    }}
                    className={`relative p-5 rounded-3xl border transition-all flex items-center gap-4 ${isActive ? 'bg-[#0081FF]/10 border-[#0081FF] shadow-lg shadow-[#0081FF]/10' : (isEnrolled ? 'bg-white/5 border-white/5' : 'bg-black/20 border-white/5 opacity-50')}`}
                  >
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl ${isActive ? 'bg-[#0081FF] text-white' : 'bg-white/5'}`}>
                      {(() => {
                        const s = course.slug.toLowerCase();
                        if (s.includes('canto') || s.includes('voz')) return '🎤';
                        if (s.includes('violao')) return '🎸';
                        if (s.includes('guitarra')) return '🎸';
                        if (s.includes('bateria')) return '🥁';
                        if (s.includes('oratoria') || s.includes('fala')) return '🗣️';
                        if (s.includes('musicalizacao') || s.includes('infantil')) {
                          return <img src={MUSICALIZACAO_ICON_URL} alt="Musicalização" className="w-full h-full object-cover rounded-2xl" />;
                        }
                        if (s.includes('piano') || s.includes('teclado')) return '🎹';
                        if (s.includes('violino')) return '🎻';
                        if (s.includes('saxofone') || s.includes('sax')) return '🎷';
                        if (s.includes('producao') || s.includes('studio')) return '🎧';
                        if (s.includes('teoria')) return '📖';
                        return '🎹';
                      })()}
                    </div>
                    <div className="flex-1">
                      <h3 className="font-bold text-white">{course.nome}</h3>
                      <p className={`text-[10px] font-black uppercase tracking-widest ${isEnrolled ? 'text-[#0081FF]' : 'text-gray-500'}`}>
                        {isAdminOrTeacher ? 'ACESSO TOTAL (ADM)' : (isEnrolled ? 'ATIVO NO SEU PLANO' : 'BLOQUEADO')}
                      </p>
                    </div>
                    {!isEnrolled && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          window.open('https://wa.me/5535997565329', '_blank');
                        }}
                        className="px-4 py-2 bg-white/5 rounded-xl text-[9px] font-black uppercase tracking-widest text-[#FF00BC] hover:bg-[#FF00BC] hover:text-white transition-all"
                      >
                        Contratar
                      </button>
                    )}
                    {isActive && <span className="material-symbols-rounded text-[#0081FF]">check_circle</span>}
                  </div>
                );
              })}
            </div>

            <div className="mt-8 text-center">
              <p className="text-xs text-gray-500 leading-relaxed mb-4">
                Quer aprender um instrumento novo? Entre em contato com nossa equipe para adicionar novos conteúdos à sua trilha.
              </p>
            </div>
          </div>
        </div>
      )}
      {/* CRITIQUE MODAL (LORENA IA REINFORCEMENT) */}
      {showCritiqueModal && (
        <div className="fixed inset-0 z-[110] bg-[#101622]/90 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in duration-300">
          <div className="w-full max-w-sm bg-[#1A202C] rounded-[2.5rem] border border-white/10 overflow-hidden shadow-2xl animate-in zoom-in-95 duration-500">
            {/* Header com Avatar */}
            <div className="bg-gradient-to-br from-[#2D3748] to-[#1A202C] p-8 text-center relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#FF00BC] blur-[60px] opacity-10"></div>
              <div className="w-20 h-20 rounded-full bg-brand-gradient p-1 mx-auto mb-4 relative z-10 shadow-xl shadow-vibe-900/40">
                <div className="w-full h-full bg-[#1A202C] rounded-full overflow-hidden flex items-center justify-center">
                  <img src={LORENA_AVATAR_URL} className="w-full h-full object-cover" alt="Lorena IA" />
                </div>
              </div>
              <h3 className="text-xl font-black text-white uppercase tracking-tighter relative z-10">Análise da Mentora</h3>
              <p className="text-[10px] text-[#FF00BC] font-bold uppercase tracking-widest mt-1 relative z-10">Lorena IA • Feedback de Performance</p>
            </div>

            {/* Content */}
            <div className="p-8 space-y-6">
              <div className="space-y-4">
                <div className="flex gap-4">
                  <span className="material-symbols-rounded text-[#0081FF] text-xl shrink-0">task_alt</span>
                  <div>
                    <h4 className="text-white text-xs font-bold uppercase mb-1">Checklist de Clareza</h4>
                    <p className="text-[11px] text-gray-400">As consoantes foram o ponto focal. A agilidade muscular é o que separa o amador do profissional.</p>
                  </div>
                </div>

                <div className="flex gap-4">
                  <span className="material-symbols-rounded text-[#6F4CE7] text-xl shrink-0">bolt</span>
                  <div>
                    <h4 className="text-white text-xs font-bold uppercase mb-1">Gestão de Tensão</h4>
                    <p className="text-[11px] text-gray-400">Fique atento à Arquitetura Corporal. Se sentir peso na garganta, reorganize seus ombros e queixo imediatamente.</p>
                  </div>
                </div>

                <div className="flex gap-4">
                  <span className="material-symbols-rounded text-[#FF00BC] text-xl shrink-0">shield</span>
                  <div>
                    <h4 className="text-white text-xs font-bold uppercase mb-1">Reforço de Autoridade</h4>
                    <p className="text-[11px] text-gray-300 font-medium italic">"Nunca peça desculpas por ocupar o espaço com sua voz. Sua intenção deve ser absoluta."</p>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setShowCritiqueModal(false)}
                className="w-full py-4 bg-[#0081FF] hover:bg-[#006bd1] text-white font-black text-xs uppercase tracking-widest rounded-2xl shadow-lg transition-all active:scale-95"
              >
                Entendido, Mentora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

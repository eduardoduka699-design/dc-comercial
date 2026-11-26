import React from 'react';
import { Target, Users, Phone, Star, Calendar, CheckSquare, FileText, CheckCircle2 } from 'lucide-react';

export default function FunnelView({ role, metrics, setMetrics, goals }) {
  const funnelType = localStorage.getItem('dc-leiseca-funnel-type') || 'com_reuniao';

  const funnelConfigs = {
    sdr: {
      title: 'Funil Comercial — SDR (Recepção de Multas)',
      stages: [
        { 
          id: 'leadsRecebidos', 
          label: 'Leads Recebidos (WhatsApp)', 
          icon: Users, 
          color: 'bg-brand-blue',
          tagRef: 'Entrada no WhatsApp'
        },
        { 
          id: 'motoristasContatados', 
          label: 'Atendimentos Realizados (Contato Feito)', 
          icon: Phone, 
          color: 'bg-[#f59e0b]', 
          benchmark: [60, 80], 
          benchmarkText: '60-80% respondem',
          tagRef: 'ATENDIMENTOS REALIZADOS / CONTATO FEITO'
        },
        { 
          id: 'casosQualificados', 
          label: 'Qualificados', 
          icon: Star, 
          color: 'bg-[#8b5cf6]', 
          benchmark: [30, 50], 
          benchmarkText: '30-50% têm perfil viável',
          tagRef: 'QUALIFICADOS - {MÊS}'
        },
        ...(funnelType === 'com_reuniao' ? [
          { 
            id: 'consultasAgendadas', 
            label: 'Reuniões Marcadas (SDR)', 
            icon: Calendar, 
            color: 'bg-[#10b981]', 
            benchmark: [50, 70], 
            benchmarkText: '50-70% agendam reunião',
            tagRef: 'REUNIOES MARCADAS - {MÊS} (SDR)'
          }
        ] : [])
      ]
    },
    closer: {
      title: 'Funil Comercial — Closer (Especialista Jurídico)',
      stages: [
        ...(funnelType === 'com_reuniao' ? [
          { 
            id: 'consultasRealizadas', 
            label: 'Reuniões Realizadas (SDR)', 
            icon: Star, 
            color: 'bg-brand-blue',
            tagRef: 'REUNIÕES REALIZADAS {MÊS} - (SDR)'
          }
        ] : [
          { 
            id: 'casosQualificados', 
            label: 'Qualificados Recebidos', 
            icon: Star, 
            color: 'bg-brand-blue',
            tagRef: 'QUALIFICADOS'
          }
        ]),
        { 
          id: 'contratosEnviados', 
          label: 'Propostas Enviadas', 
          icon: FileText, 
          color: 'bg-[#f59e0b]', 
          benchmark: [60, 80], 
          benchmarkText: '60-80% recebem proposta',
          tagRef: 'PROPOSTA ENVIADA - {MÊS}'
        },
        { 
          id: 'contratosAssinados', 
          label: 'Contratos Assinados (Aguardando Pagamento)', 
          icon: CheckSquare, 
          color: 'bg-purple-400', 
          benchmark: [40, 60], 
          benchmarkText: 'Aguardando compensação',
          tagRef: 'CONTRATO ASSINADO'
        },
        { 
          id: 'contratosFechados', 
          label: 'Pagamento Realizado (Fechado)', 
          icon: CheckCircle2, 
          color: 'bg-[#10b981]', 
          benchmark: [20, 35], 
          benchmarkText: 'Honorários pagos',
          tagRef: 'PAGAMENTO REALIZADO {MÊS}'
        }
      ]
    }
  };

  const config = funnelConfigs[role] || funnelConfigs.sdr;
  const roleMetrics = metrics[role] || {};

  const handleChange = (id, value) => {
    setMetrics(prev => ({
      ...prev,
      [role]: {
        ...prev[role],
        [id]: Number(value)
      }
    }));
  };

  const handleApplyGoalsToMetrics = () => {
    if (!goals) return;
    setMetrics(prev => ({
      ...prev,
      [role]: {
        ...prev[role],
        ...goals
      }
    }));
  };

  const calculateConversion = (currentIndex, val) => {
    if (currentIndex === 0) return null;
    const prevId = config.stages[currentIndex - 1]?.id;
    const prevVal = roleMetrics[prevId] || 0;
    if (!prevVal || prevVal === 0) return 0;
    return (val / prevVal) * 100;
  };

  const getBenchmarkStatus = (conversion, benchmark) => {
    if (!conversion || !benchmark) return null;
    if (conversion >= benchmark[0]) return 'good';
    return 'bad';
  };

  const topValue = roleMetrics[config.stages[0]?.id] || 0;
  const bottomValue = roleMetrics[config.stages[config.stages.length - 1]?.id] || 0;
  const totalConversion = topValue > 0 ? (bottomValue / topValue) * 100 : 0;
  const ticketMedio = roleMetrics.honorariosMedios || 5000;
  const roas = bottomValue * ticketMedio;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Left Column - Inputs */}
      <div className="bg-bg-card p-6 rounded-2xl border border-border">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <Users size={20} className="text-brand-blue" />
            <h2 className="text-lg font-bold text-text-main">{config.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {goals && (
              <button
                type="button"
                onClick={handleApplyGoalsToMetrics}
                className="text-xs bg-brand-blue/10 hover:bg-brand-blue/20 text-brand-blue font-bold px-3 py-1 rounded-lg border border-brand-blue/30 transition-colors flex items-center gap-1.5"
                title="Preencher com as metas definidas na Engenharia Reversa"
              >
                <Target size={13} /> Sincronizar com Metas
              </button>
            )}
            <span className="text-xs bg-brand-blue/20 text-brand-blue px-2 py-1 rounded">Lançamento de Resultados</span>
          </div>
        </div>
        
        <p className="text-xs text-text-muted mb-6">Insira os volumes reais alcançados neste mês para atualizar os gráficos do Dashboard automaticamente.</p>

        <div className="space-y-4">
          {config.stages.map((stage, index) => {
            const Icon = stage.icon;
            const val = roleMetrics[stage.id] ?? 0;
            const conversion = calculateConversion(index, val);
            const status = getBenchmarkStatus(conversion, stage.benchmark);
            const stageGoal = goals?.[stage.id];

            return (
              <div key={stage.id}>
                <div className="flex justify-between items-end mb-2">
                  <div className="flex items-center gap-2">
                    <Icon size={14} className={stage.color.replace('bg-', 'text-')} />
                    <div>
                      <label className="text-sm font-medium text-text-main block">{stage.label}</label>
                      {stage.tagRef && (
                        <span className="text-[10px] text-text-muted/60 font-mono block">
                          🏷️ {stage.tagRef}
                        </span>
                      )}
                    </div>
                    {stageGoal !== undefined && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-blue/10 text-brand-blue font-bold border border-brand-blue/20 flex items-center gap-1">
                        <Target size={10} /> Meta: {Number(stageGoal).toLocaleString('pt-BR')}
                      </span>
                    )}
                  </div>
                  {conversion !== null && (
                    <span className={`text-xs font-bold ${status === 'good' ? 'text-[#10b981]' : 'text-[#f59e0b]'}`}>
                      {conversion.toFixed(1)}% {status === 'good' ? 'ok.' : 'atenção'}
                    </span>
                  )}
                </div>
                <input 
                  type="number"
                  value={val}
                  onChange={(e) => handleChange(stage.id, e.target.value)}
                  className="w-full bg-bg-main border border-border rounded-lg py-2.5 px-4 text-text-main font-medium focus:outline-none focus:border-brand-blue"
                />
                {stage.benchmarkText && (
                  <p className="text-[10px] text-text-muted mt-1">
                    Benchmark de mercado: {stage.benchmarkText}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-8 pt-6 border-t border-border">
          <div className="flex justify-between items-end mb-2">
            <label className="text-sm font-medium text-text-main">Ticket Médio (Vendas)</label>
            <span className="text-xs font-bold text-[#f59e0b]">R$ {Number(ticketMedio || 0).toLocaleString('pt-BR')}</span>
          </div>
          <input 
            type="number"
            value={ticketMedio}
            onChange={(e) => handleChange('honorariosMedios', e.target.value)}
            className="w-full bg-bg-main border border-border rounded-lg py-2.5 px-4 text-text-main font-medium focus:outline-none focus:border-brand-blue"
          />
        </div>

        <div className="mt-6 flex flex-col md:flex-row gap-4">
          <div className="flex-1 bg-bg-main p-4 rounded-xl border border-border">
            <p className="text-[10px] text-text-muted uppercase tracking-widest text-center mb-1">Conversão Geral</p>
            <p className="text-2xl font-bold text-[#f97316] text-center">{totalConversion.toFixed(1)}%</p>
            <p className="text-[10px] text-text-muted text-center mt-1">{topValue} início - {bottomValue} fim</p>
          </div>
          <div className="flex-1 bg-bg-main p-4 rounded-xl border border-[#10b981]/30">
            <p className="text-[10px] text-text-muted uppercase tracking-widest text-center mb-1">Faturamento Gerado</p>
            <p className="text-2xl font-bold text-[#10b981] text-center">R$ {Number(roas || 0).toLocaleString('pt-BR')}</p>
          </div>
        </div>
      </div>

      {/* Right Column - Visual Funnel */}
      <div className="bg-bg-card p-6 rounded-2xl border border-border flex flex-col">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-sm font-bold text-text-main">Taxas de Conversão Reais</h3>
          {goals && (
            <span className="text-[10px] text-brand-blue font-semibold bg-brand-blue/10 px-2.5 py-1 rounded-full border border-brand-blue/20 flex items-center gap-1">
              <Target size={11} /> Metas Conectadas
            </span>
          )}
        </div>
        
        {/* CSS Clip-Path Funnel */}
        <div className="flex-1 flex flex-col items-center justify-center py-6">
          <div 
            className="w-full max-w-[320px] h-[320px] flex flex-col"
            style={{ clipPath: 'polygon(0 0, 100% 0, 68% 100%, 32% 100%)' }}
          >
            {config.stages.map((stage) => {
              const val = roleMetrics[stage.id] ?? 0;
              const Icon = stage.icon;
              const stageGoal = goals?.[stage.id];
              return (
                <div key={stage.id} className={`flex-1 flex flex-col items-center justify-center ${stage.color} p-1 text-center`}>
                  <div className="flex items-center gap-1 text-white/90 text-xs mb-0.5 font-medium">
                    <Icon size={12} /> {stage.label}
                  </div>
                  <div className="text-2xl font-bold text-white leading-none">
                    {Number(val).toLocaleString('pt-BR')}
                  </div>
                  {stageGoal !== undefined && (
                    <div className="text-[10px] text-white/80 font-medium mt-0.5">
                      Meta: {Number(stageGoal).toLocaleString('pt-BR')}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Stage to Stage list */}
        <div className="mt-8 space-y-2">
          {config.stages.map((stage, index) => {
            if (index === 0) return null;
            const prevStage = config.stages[index - 1];
            const conversion = calculateConversion(index, roleMetrics[stage.id] || 0);
            const status = getBenchmarkStatus(conversion, stage.benchmark);
            const isGood = status === 'good';
            
            return (
              <div key={stage.id} className={`flex justify-between items-center p-3 rounded-lg border ${isGood ? 'border-[#10b981]/20 bg-[#10b981]/5' : 'border-[#f59e0b]/20 bg-[#f59e0b]/5'}`}>
                <span className="text-xs text-text-muted">
                  {prevStage.label} - {stage.label}
                </span>
                <div className="flex items-center gap-4">
                  <span className="text-[10px] text-text-muted">
                    meta: {stage.benchmark ? `${stage.benchmark[0]}-${stage.benchmark[1]}%` : '-'}
                  </span>
                  <span className={`text-xs font-bold ${isGood ? 'text-[#10b981]' : 'text-[#f59e0b]'}`}>
                    {conversion.toFixed(1)}%
                  </span>
                </div>
              </div>
            );
          })}
          
          <div className="flex justify-between items-center p-3 rounded-lg border border-[#f97316]/20 bg-[#f97316]/5 mt-4">
            <span className="text-xs font-bold text-text-main">
              Conversão Geral ({config.stages[0]?.label} - {config.stages[config.stages.length-1]?.label})
            </span>
            <span className="text-xs font-bold text-[#f97316]">
              {totalConversion.toFixed(1)}%
            </span>
          </div>
        </div>

      </div>
    </div>
  );
}

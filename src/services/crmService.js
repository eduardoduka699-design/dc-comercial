import { supabase } from '../supabaseClient.js';
import { baseMetrics } from '../data/mockData.js';

const LOCAL_STORAGE_METRICS_KEY = 'dc-leiseca-metrics';
const LOCAL_STORAGE_LEADS_KEY = 'dc-leiseca-crm-leads';
const LOCAL_STORAGE_CRM_STATUS_KEY = 'dc-leiseca-crm-status';

export const crmService = {
  /**
   * Busca a lista de leads reais e métricas do CRM
   */
  async fetchLiveCRMData() {
    let leads = [];

    // 1. Tenta buscar direto no Supabase (paginado de 1000 em 1000 para não cortar quando passar de 1000 leads)
    if (supabase) {
      try {
        const PAGE_SIZE = 1000;
        let from = 0;
        let allLeads = [];
        while (true) {
          const { data, error } = await supabase
            .from('crm_leads')
            .select('*')
            .order('updated_at', { ascending: false })
            .range(from, from + PAGE_SIZE - 1);

          if (error || !Array.isArray(data) || data.length === 0) break;
          allLeads = allLeads.concat(data);
          if (data.length < PAGE_SIZE) break;
          from += PAGE_SIZE;
        }
        if (allLeads.length > 0) {
          leads = allLeads;
        }
      } catch (err) {
        console.warn('[crmService] Supabase offline ou indisponível:', err);
      }
    }

    // 2. Se vazio ou sem Supabase, faz fallback para o endpoint da API no Vercel
    if (leads.length === 0) {
      try {
        const res = await fetch('https://dc-comercial.vercel.app/api/webhook/legendary', {
          headers: { 'Accept': 'application/json' }
        });
        if (res.ok) {
          const json = await res.json();
          if (Array.isArray(json.recentLeads) && json.recentLeads.length > 0) {
            leads = json.recentLeads;
          }
        }
      } catch (err) {
        console.warn('[crmService] Falha ao consultar endpoint da API:', err);
      }
    }

    // 3. Fallback para cache local se ainda estiver vazio
    if (leads.length === 0) {
      try {
        const cached = localStorage.getItem(LOCAL_STORAGE_LEADS_KEY);
        if (cached) leads = JSON.parse(cached);
      } catch {}
    } else {
      try {
        localStorage.setItem(LOCAL_STORAGE_LEADS_KEY, JSON.stringify(leads));
      } catch {}
    }

    // 4. Calcula as métricas reais a partir dos leads
    const aggregated = this.calculateMetricsFromLeads(leads);

    const crmStatus = {
      connected: leads.length > 0,
      totalLeads: leads.length,
      lastSync: new Date().toISOString(),
      crmName: 'Legendary Hub II (WhatsApp)'
    };

    try {
      localStorage.setItem(LOCAL_STORAGE_CRM_STATUS_KEY, JSON.stringify(crmStatus));
    } catch {}

    return {
      status: crmStatus,
      leads,
      metrics: aggregated
    };
  },

  getCurrentMonthName() {
    const monthNames = [
      'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
      'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'
    ];
    return monthNames[new Date().getMonth()];
  },

  /**
   * Identifica se um lead fechou venda no mês corrente (padrão: "pagamento realizado {mês}")
   * Puxa estritamente a tag oficial solicitada: "pagamento realizado novembro", "pagamento realizado dezembro", etc.
   */
  isPagoLead(lead, targetMonth = null) {
    if (!lead) return false;
    const month = (targetMonth || this.getCurrentMonthName()).toLowerCase();
    const tags = Array.isArray(lead.tags) ? lead.tags.map(t => String(t).toLowerCase().trim()) : [];
    const tagsStr = tags.join(' ');

    return tagsStr.includes(`pagamento realizado ${month}`) ||
           tagsStr.includes(`pagamento realizado - ${month}`) ||
           tagsStr.includes(`pagamento realizado (${month})`) ||
           (tagsStr.includes('pagamento realizado') && tagsStr.includes(month)) ||
           (tagsStr.includes('pago') && tagsStr.includes(month));
  },

  /**
   * Identifica se um lead pertence estritamente ao Tráfego Pago oficial da assessoria (Lei Seca)
   * no mês corrente (ex: novembro), eliminando contatos pessoais, indicações e meses passados.
   */
  isTrafficLead(lead, targetMonth = null) {
    if (!lead) return false;
    const monthName = (targetMonth || this.getCurrentMonthName()).toLowerCase();
    const tags = Array.isArray(lead.tags) ? lead.tags.map(t => String(t).toLowerCase().trim()) : [];
    const tagsStr = tags.join(' ');

    // 1. Bloqueia indicações e orgânicos
    if (tagsStr.includes('indica') || tagsStr.includes('organico') || tagsStr.includes('ôrganico')) {
      return false;
    }

    // 2. Bloqueia contatos que pertencem explicitamente a outros meses
    const allMonths = ['julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho'];
    const otherMonths = allMonths.filter(m => m !== monthName);
    const hasOtherMonth = otherMonths.some(m => tagsStr.includes(m));
    const hasTargetMonth = tagsStr.includes(monthName);

    if (hasOtherMonth && !hasTargetMonth) {
      return false;
    }

    // 3. Regra oficial: deve conter a tag do mês corrente
    if (hasTargetMonth) {
      return true;
    }

    // 4. Se chegou no mês corrente (novembro) e não pertence a outro mês nem é orgânico/indicação:
    const dtStr = lead.created_at || lead.updated_at;
    if (!dtStr) return false;
    const leadDate = new Date(dtStr);
    const now = new Date();
    return leadDate.getMonth() === now.getMonth() && leadDate.getFullYear() === now.getFullYear();
  },

  /**
   * Transforma a lista de leads reais nas métricas da Gestão Comercial
   * filtrando estritamente Tráfego Pago do mês corrente.
   */
  calculateMetricsFromLeads(leads, filterTraffic = true, targetMonth = null) {
    if (!Array.isArray(leads) || leads.length === 0) {
      return null;
    }

    const month = targetMonth || this.getCurrentMonthName();
    const list = filterTraffic
      ? leads.filter(l => this.isTrafficLead(l, month))
      : leads;

    if (list.length === 0) {
      return {
        sdr: { leadsRecebidos: 0, motoristasContatados: 0, casosQualificados: 0, consultasAgendadas: 0 },
        closer: { consultasRealizadas: 0, contratosEnviados: 0, contratosAssinados: 0, contratosFechados: 0, honorariosMedios: 1517 },
        totalHonorarios: 0
      };
    }

    let sdrRecebidos = list.length;
    let sdrContatados = 0;
    let sdrQualificados = 0;
    let sdrAgendados = 0;

    let closerRealizadas = 0;
    let closerEnviados = 0;
    let closerAssinados = 0;
    let closerFechados = 0;
    let totalHonorarios = 0;

    list.forEach(lead => {
      const tags = Array.isArray(lead.tags) ? lead.tags : [];
      const tagsStr = tags.join(' ').toLowerCase();
      const statusTicket = (lead.status_ticket || '').toLowerCase();

      // 1. Pagamento Realizado = FECHADO (Puxa estritamente a tag do mês atual, ex: "pagamento realizado novembro")
      const isPago = this.isPagoLead(lead, month);

      // 2. Contrato Assinado (aguardando pagamento)
      const isAssinado = (tagsStr.includes('assinado') || 
                         tagsStr.includes('assinatura') || 
                         tagsStr.includes('assinou')) && !isPago;

      // 3. Proposta Enviada
      const isProposta = tagsStr.includes('proposta') || 
                         tagsStr.includes('contrato enviado');

      // 4. Reuniões Realizadas
      const isReuniaoRealizada = tagsStr.includes('reuniões realizadas') ||
                                tagsStr.includes('reunioes realizadas') ||
                                tagsStr.includes('reunião realizada') ||
                                tagsStr.includes('reuniao realizada') ||
                                tagsStr.includes('compareceu') ||
                                tagsStr.includes('comparecimento');

      // 5. Reuniões Marcadas (SDR)
      const isReuniaoMarcada = tagsStr.includes('reuniões marcadas') ||
                               tagsStr.includes('reunioes marcadas') ||
                               tagsStr.includes('reunião marcada') ||
                               tagsStr.includes('reuniao marcada') ||
                               tagsStr.includes('agendad');

      // 6. Qualificados
      const isQualificado = (tagsStr.includes('qualific') || 
                             tagsStr.includes('viável') || 
                             tagsStr.includes('viavel') || 
                             tagsStr.includes('perfil')) && 
                            !tagsStr.includes('desqualific');

      // 7. Contatados / Atendimentos Realizados (SDR) / Contato Feito / Follow-up
      const isContatado = tagsStr.includes('atendimento') || 
                          tagsStr.includes('contato') || 
                          tagsStr.includes('follow') || 
                          statusTicket === 'open' || 
                          statusTicket === 'aberto';

      // Closer
      if (isPago) {
        closerFechados++;
        totalHonorarios += Number(lead.valor_honorarios || 0);
      }
      if (isAssinado && !isPago) {
        closerAssinados++;
      }
      if (isProposta || isAssinado || isPago) {
        closerEnviados++;
      }
      if (isReuniaoRealizada || isProposta || isAssinado || isPago) {
        closerRealizadas++;
      }

      // SDR
      if (isReuniaoMarcada || isReuniaoRealizada || isProposta || isAssinado || isPago) {
        sdrAgendados++;
      }
      if (isQualificado || isReuniaoMarcada || isReuniaoRealizada || isProposta || isAssinado || isPago) {
        sdrQualificados++;
      }
      if (isContatado || isQualificado || isReuniaoMarcada || isReuniaoRealizada || isProposta || isAssinado || isPago) {
        sdrContatados++;
      }
    });

    const defaultTkm = 1327.78; // Benchmark oficial do Tráfego Pago Novembro (R$ 11.950 / 9 vendas)
    const honorariosMedios = closerFechados > 0 && totalHonorarios > 0
      ? Math.round(totalHonorarios / closerFechados)
      : defaultTkm;

    const faturamentoTotalReal = totalHonorarios > 0
      ? totalHonorarios
      : Math.round(closerFechados * defaultTkm);

    return {
      sdr: {
        leadsRecebidos: sdrRecebidos,
        motoristasContatados: sdrContatados,
        casosQualificados: sdrQualificados,
        consultasAgendadas: sdrAgendados
      },
      closer: {
        consultasRealizadas: closerRealizadas,
        contratosEnviados: closerEnviados,
        contratosAssinados: closerAssinados,
        contratosFechados: closerFechados,
        honorariosMedios: Math.round(honorariosMedios),
        faturamentoTotal: faturamentoTotalReal
      },
      totalHonorarios: faturamentoTotalReal
    };
  },

  /**
   * Atualiza o valor de honorários de um lead diretamente no Supabase
   */
  async updateLeadHonorarios(leadId, valor) {
    const numVal = parseFloat(valor) || 0;
    if (supabase) {
      try {
        const { error } = await supabase
          .from('crm_leads')
          .update({ valor_honorarios: numVal, updated_at: new Date().toISOString() })
          .eq('id', leadId);
        if (error) {
          console.error('[crmService] Erro ao atualizar honorários:', error);
          return { success: false, error };
        }
        await this.syncWithComercial();
        return { success: true, valor: numVal };
      } catch (err) {
        console.error('[crmService] Exceção ao atualizar honorários:', err);
        return { success: false, error: err };
      }
    }
    return { success: false, error: 'Supabase offline' };
  },

  /**
   * Sincroniza métricas reais com o localStorage e emite evento para atualizar o app
   */
  async syncWithComercial() {
    const liveData = await this.fetchLiveCRMData();
    if (liveData && liveData.metrics) {
      try {
        localStorage.setItem(LOCAL_STORAGE_METRICS_KEY, JSON.stringify(liveData.metrics));
        window.dispatchEvent(new CustomEvent('dc-metrics-updated', { detail: liveData.metrics }));
        window.dispatchEvent(new CustomEvent('dc-crm-synced', { detail: liveData }));
      } catch (e) {
        console.error('[crmService] Erro ao sincronizar com Comercial:', e);
      }
    }
    return liveData;
  },

  /**
   * Assina atualizações em tempo real (Supabase Realtime + Polling)
   */
  subscribeToLiveUpdates(onUpdate) {
    let channel = null;

    if (supabase) {
      try {
        channel = supabase
          .channel('public:crm_leads')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'crm_leads' }, async () => {
            const data = await this.syncWithComercial();
            if (onUpdate) onUpdate(data);
          })
          .subscribe();
      } catch (err) {
        console.warn('[crmService] Erro ao abrir canal realtime:', err);
      }
    }

    // Polling a cada 20 segundos para garantir frescor mesmo sem WebSocket
    const intervalId = setInterval(async () => {
      const data = await this.syncWithComercial();
      if (onUpdate) onUpdate(data);
    }, 20000);

    return () => {
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
      clearInterval(intervalId);
    };
  }
};

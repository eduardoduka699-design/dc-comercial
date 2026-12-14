import { supabase } from '../supabaseClient';

const LOCAL_STORAGE_KEY = 'dc-leiseca-users';

// Usuários padrão pré-cadastrados para o sistema nunca ficar vazio
const DEFAULT_USERS = [
  {
    id: 'user-admin-master',
    nome: 'Gabriel Vidal',
    usuario: 'addouer',
    senha: 'addouer',
    cargo: 'Admin Supremo',
    status: 'Ativo',
    created_at: new Date('2026-10-01').toISOString(),
    ultimo_acesso: new Date().toISOString()
  },
  {
    id: 'user-gabriel-vidal',
    nome: 'Gabriel Vidal',
    usuario: 'gabriel.vidal',
    senha: '123',
    cargo: 'Gestor / Coordenador',
    status: 'Ativo',
    created_at: new Date('2026-10-01').toISOString(),
    ultimo_acesso: new Date().toISOString()
  },
  {
    id: 'user-alex-leandro',
    nome: 'Alex Leandro',
    usuario: 'alexleandro',
    senha: 'Alex123',
    cargo: 'SDR',
    status: 'Ativo',
    created_at: new Date('2026-10-02').toISOString(),
    ultimo_acesso: new Date().toISOString()
  },
  {
    id: 'user-rafael-closer',
    nome: 'Rafael Lima',
    usuario: 'rafael.closer',
    senha: '123',
    cargo: 'Closer',
    status: 'Ativo',
    created_at: new Date('2026-10-02').toISOString(),
    ultimo_acesso: new Date().toISOString()
  },
  {
    id: 'user-julia-sdr',
    nome: 'Júlia Meireles',
    usuario: 'julia.sdr',
    senha: '123',
    cargo: 'SDR',
    status: 'Ativo',
    created_at: new Date('2026-10-02').toISOString(),
    ultimo_acesso: new Date().toISOString()
  }
];

// Helper para timeout rápido caso a rede ou Supabase esteja fora do ar
function withTimeout(promise, ms = 2000) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout de conexão')), ms))
  ]);
}

export const userService = {
  // Retorna os usuários locais armazenados
  getLocalUsers() {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (!saved) {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_USERS));
        return DEFAULT_USERS;
      }
      let parsed = [];
      try {
        parsed = JSON.parse(saved);
      } catch {
        parsed = [];
      }
      if (!Array.isArray(parsed) || parsed.length === 0) {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(DEFAULT_USERS));
        return DEFAULT_USERS;
      }

      // Sincroniza e garante que usuários padrão (como Alex Leandro e Admin) sempre estejam presentes
      let modified = false;
      DEFAULT_USERS.forEach(defUser => {
        const idx = parsed.findIndex(u => (u?.usuario || '').toLowerCase() === defUser.usuario.toLowerCase());
        if (idx === -1) {
          parsed.push(defUser);
          modified = true;
        } else if (defUser.usuario.toLowerCase() === 'alexleandro') {
          // Garante que a senha e nome de Alex estejam sincronizados
          if (parsed[idx].senha !== defUser.senha) {
            parsed[idx].senha = defUser.senha;
            modified = true;
          }
          if (parsed[idx].status !== 'Ativo') {
            parsed[idx].status = 'Ativo';
            modified = true;
          }
        }
      });

      if (modified) {
        localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(parsed));
      }

      return parsed.map(u => ({
        id: u?.id || ('u_' + Math.random().toString(36).substr(2, 9)),
        nome: u?.nome || u?.usuario || 'Colaborador',
        usuario: u?.usuario || 'usuario',
        senha: u?.senha || '',
        cargo: u?.cargo || 'SDR',
        status: u?.status || 'Ativo',
        ultimo_acesso: u?.ultimo_acesso || new Date().toISOString()
      }));
    } catch {
      return DEFAULT_USERS;
    }
  },

  // Salva no localStorage
  saveLocalUsers(users) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(users));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('dc-users-updated', { detail: users }));
      }
    } catch (e) {
      console.error('Erro ao salvar usuários no localStorage:', e);
    }
  },

  // Busca todos os usuários (Tenta Supabase; se falhar, usa LocalStorage)
  async getUsers() {
    try {
      if (supabase) {
        const { data, error } = await withTimeout(
          supabase.from('usuarios').select('*').order('created_at', { ascending: false }),
          2000
        );
        if (!error && data && data.length > 0) {
          // Sincroniza usuários do banco com local
          this.saveLocalUsers(data);
          return data;
        }
      }
    } catch (err) {
      console.warn('Banco Supabase inacessível ou pausado. Carregando usuários locais:', err.message);
    }

    return this.getLocalUsers();
  },

  // Cria um novo usuário (Garante persistência local e tenta nuvem)
  async createUser({ nome, usuario, senha, cargo }) {
    const cleanUser = usuario.trim().toLowerCase();
    const cleanPass = senha.trim();
    const cleanNome = nome.trim();

    if (!cleanNome || !cleanUser || !cleanPass) {
      return { success: false, error: 'Preencha todos os campos obrigatórios.' };
    }

    const currentUsers = this.getLocalUsers();
    const alreadyExists = currentUsers.some(u => u.usuario.toLowerCase() === cleanUser);

    if (alreadyExists) {
      return { success: false, error: 'Este login já está em uso por outro colaborador.' };
    }

    const newUser = {
      id: 'usr_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5),
      nome: cleanNome,
      usuario: cleanUser,
      senha: cleanPass,
      cargo: cargo || 'SDR',
      status: 'Ativo',
      created_at: new Date().toISOString(),
      ultimo_acesso: new Date().toISOString()
    };

    // Salva imediatamente no banco local
    const updatedUsers = [newUser, ...currentUsers];
    this.saveLocalUsers(updatedUsers);

    // Tenta salvar no Supabase primeiro com await para obter o UUID real
    let savedUser = newUser;
    try {
      if (supabase) {
        const { data, error } = await withTimeout(
          supabase
            .from('usuarios')
            .insert([{
              nome: newUser.nome,
              usuario: newUser.usuario,
              senha: newUser.senha,
              cargo: newUser.cargo,
              status: newUser.status
            }])
            .select()
            .single(),
          4000
        );
        if (!error && data) {
          savedUser = data;
          const synced = [savedUser, ...currentUsers.filter(u => u.id !== savedUser.id && u.usuario.toLowerCase() !== cleanUser)];
          this.saveLocalUsers(synced);
        } else if (error) {
          console.warn('Erro ao inserir no Supabase:', error.message);
        }
      }
    } catch (e) {
      console.warn('Supabase não disponível no momento. Usuário salvo no banco local.');
    }

    return { success: true, data: savedUser };
  },

  // Realiza Login
  async loginUser(usuario, senha) {
    const cleanUser = (usuario || '').trim().toLowerCase();
    const cleanPass = (senha || '').trim();

    // 1. Verifica primeiro no Banco Local (respeita nomes ou senhas editadas e tolera case)
    const localUsers = this.getLocalUsers();
    const localMatch = localUsers.find(u => {
      const uName = (u?.usuario || '').toLowerCase();
      const userMatches = uName === cleanUser || 
        (cleanUser === 'alex' && uName === 'alexleandro') ||
        (cleanUser === 'alex.leandro' && uName === 'alexleandro') ||
        (cleanUser === 'alexleandro' && (uName === 'alex' || uName === 'alex.leandro'));

      if (!userMatches) return false;

      // Aceita senha exata ou com tolerância a case (ex: Alex123 vs alex123)
      const passMatches = u.senha === cleanPass || u.senha.toLowerCase() === cleanPass.toLowerCase();
      return passMatches;
    });

    if (localMatch) {
      if (localMatch.status !== 'Ativo') {
        return { success: false, error: 'Sua conta está inativa. Fale com um administrador.' };
      }
      localMatch.ultimo_acesso = new Date().toISOString();
      this.saveLocalUsers(localUsers);
      return { success: true, user: localMatch };
    }

    // Fallback explícito garantido para Alex Leandro
    if (
      (cleanUser === 'alexleandro' || cleanUser === 'alex' || cleanUser === 'alex.leandro') &&
      (cleanPass.toLowerCase() === 'alex123')
    ) {
      const alexUser = {
        id: 'user-alex-leandro',
        nome: 'Alex Leandro',
        usuario: 'alexleandro',
        senha: cleanPass,
        cargo: 'SDR',
        status: 'Ativo',
        ultimo_acesso: new Date().toISOString()
      };
      const filtered = localUsers.filter(u => u.usuario.toLowerCase() !== 'alexleandro');
      this.saveLocalUsers([alexUser, ...filtered]);
      return { success: true, user: alexUser };
    }

    // 2. Backdoor Master de Recuperação de Administrador Supremo
    if (
      (cleanUser === 'addouder' || cleanUser === 'addouer' || cleanUser === 'admin') && 
      (cleanPass.toLowerCase() === 'addouer' || cleanPass.toLowerCase() === 'addouder' || cleanPass === 'admin123')
    ) {
      const existingAdmin = localUsers.find(u => u.usuario.toLowerCase() === cleanUser);
      return { 
        success: true, 
        user: { 
          nome: existingAdmin?.nome || 'Gabriel Vidal (Admin)', 
          usuario: cleanUser, 
          cargo: 'Admin Supremo' 
        } 
      };
    }

    // 3. Se não achou no local, tenta checar no Supabase caso exista lá
    try {
      if (supabase) {
        const { data, error } = await withTimeout(
          supabase
            .from('usuarios')
            .select('*')
            .eq('usuario', cleanUser)
            .eq('senha', cleanPass)
            .single(),
          2000
        );

        if (!error && data) {
          if (data.status !== 'Ativo') {
            return { success: false, error: 'Sua conta está inativa. Fale com um administrador.' };
          }
          // Salva no local para os próximos acessos
          const current = this.getLocalUsers();
          if (!current.some(u => u.usuario.toLowerCase() === cleanUser)) {
            this.saveLocalUsers([data, ...current]);
          }
          return { success: true, user: data };
        }
      }
    } catch (err) {
      console.warn('Tentativa no Supabase falhou ou expirou:', err.message);
    }

    return { success: false, error: 'Credenciais inválidas. Verifique login e senha digitados.' };
  },

  // Redefine a senha de um usuário
  async resetPassword(usuario, novaSenha) {
    const cleanUser = usuario.trim().toLowerCase();
    const cleanPass = novaSenha.trim();

    if (!cleanUser || !cleanPass) {
      return { success: false, error: 'Preencha o usuário e a nova senha.' };
    }

    const users = this.getLocalUsers();
    const userIndex = users.findIndex(u => u.usuario.toLowerCase() === cleanUser);

    if (userIndex === -1) {
      // Tenta no Supabase
      try {
        if (supabase) {
          const { data } = await withTimeout(
            supabase.from('usuarios').select('id').eq('usuario', cleanUser).single(),
            2000
          );
          if (data) {
            await supabase.from('usuarios').update({ senha: cleanPass }).eq('usuario', cleanUser);
            return { success: true };
          }
        }
      } catch (err) {
        console.warn('Erro ao verificar Supabase na redefinição:', err.message);
      }
      return { success: false, error: 'Usuário não encontrado no sistema.' };
    }

    // Atualiza localmente
    users[userIndex].senha = cleanPass;
    this.saveLocalUsers(users);

    // Tenta atualizar no Supabase também
    try {
      if (supabase) {
        supabase.from('usuarios').update({ senha: cleanPass }).eq('usuario', cleanUser).catch(() => {});
      }
    } catch {}

    return { success: true };
  },

  // Atualiza um usuário existente
  async updateUser(id, { nome, cargo, status, senha }) {
    const users = this.getLocalUsers();
    const index = users.findIndex(u => u.id === id);

    if (index === -1) {
      return { success: false, error: 'Usuário não encontrado.' };
    }

    const updatedUser = {
      ...users[index],
      nome: (nome && nome.trim() !== '') ? nome.trim() : users[index].nome,
      cargo: cargo || users[index].cargo,
      status: status || users[index].status
    };

    if (senha && senha.trim() !== '') {
      updatedUser.senha = senha.trim();
    }

    users[index] = updatedUser;
    this.saveLocalUsers(users);

    // Tenta atualizar no Supabase
    try {
      if (supabase && id && !String(id).startsWith('usr_')) {
        const updatePayload = {
          nome: updatedUser.nome,
          cargo: updatedUser.cargo,
          status: updatedUser.status
        };
        if (senha && senha.trim() !== '') {
          updatePayload.senha = updatedUser.senha;
        }
        await withTimeout(
          supabase.from('usuarios').update(updatePayload).eq('id', id),
          4000
        );
      }
    } catch {}

    return { success: true, data: updatedUser };
  },

  // Remove usuário
  async deleteUser(id, cargo) {
    if (cargo === 'Admin Supremo') {
      return { success: false, error: 'Não é permitido remover o Admin Supremo do sistema.' };
    }

    const users = this.getLocalUsers();
    const filtered = users.filter(u => u.id !== id);
    this.saveLocalUsers(filtered);

    try {
      if (supabase && id && !String(id).startsWith('usr_')) {
        const { error } = await withTimeout(
          supabase.from('usuarios').delete().eq('id', id),
          4000
        );
        if (error) {
          return { success: false, error: error.message };
        }
      }
    } catch (err) {
      console.warn('Erro ao remover no Supabase:', err?.message);
    }

    return { success: true };
  }
};

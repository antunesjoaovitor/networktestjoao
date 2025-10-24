const express = require('express');
const { spawn } = require('child_process');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const allowed = new Set(['ping', 'traceroute', 'nslookup', 'nc']);

function isValidTarget(t) {
  if (!t || typeof t !== 'string') return false;
  t = t.trim();
  const ipv4 = /^(?:(?:25[0-5]|2[0-4]\d|[01]?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d?\d)$/;
  if (ipv4.test(t)) return true;
  const host = /^(?=.{1,253}$)(?!-)[A-Za-z0-9-]{1,63}(?:\.(?!-)[A-Za-z0-9-]{1,63})*$/;
  return host.test(t);
}

app.post('/run', (req, res) => {
  const { action, target, count = 4, port } = req.body;

  if (!allowed.has(action)) return res.status(403).json({ error: 'Ação não permitida' });
  if (!isValidTarget(target)) return res.status(400).json({ error: 'Alvo inválido' });

  let cmd = action;
  let args = [];
  let responded = false; // ✅ CORREÇÃO: Evitar múltiplas respostas

  const countFlag = process.platform === 'win32' ? '-n' : '-c';

  let killTimeoutMs = 20000;
  
  if (action === 'ping') {
    args = [countFlag, String(count), target];
    cmd = 'ping';
  } else if (action === 'traceroute') {
    if (process.platform === 'win32') {
      cmd = 'tracert';
      args = [target];
    } else {
      cmd = 'traceroute';
      args = [target];
    }
    // ✅ CORREÇÃO: Timeout aumentado para traceroute
    killTimeoutMs = 60000; // 60 segundos
  } else if (action === 'nslookup') {
    cmd = 'nslookup';
    // ✅ CORREÇÃO: Usar DNS público no Windows
    if (process.platform === 'win32') {
      args = [target, '8.8.8.8']; // Google DNS
    } else {
      args = [target];
    }
  } else if (action === 'nc') {
    if (!port || isNaN(Number(port))) {
      return res.status(400).json({ error: 'Porta inválida para nc' });
    }
    if (process.platform === 'win32') {
      cmd = 'telnet';
      args = [target, port.toString()];
    } else {
      cmd = 'nc';
      args = ['-zv', target, port.toString()];
    }
  } else {
    return res.status(400).json({ error: 'Ação desconhecida' });
  }

  console.log(`Executando: ${cmd} ${args.join(' ')} (timeout: ${killTimeoutMs/1000}s)`);

  try {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      try { 
        child.kill(); 
        console.log(`Comando ${cmd} interrompido por timeout`);
        
        // ✅ CORREÇÃO: Garantir apenas uma resposta
        if (!responded) {
          responded = true;
          res.json({ 
            stdout: stdout, 
            stderr: stderr + `\n⏰ Timeout: Comando interrompido após ${killTimeoutMs/1000} segundos`, 
            code: null, 
            signal: 'SIGTERM',
            timeout: true
          });
        }
      } catch (e) {}
    }, killTimeoutMs);

    child.stdout.on('data', (d) => { stdout += d.toString(); });
    child.stderr.on('data', (d) => { stderr += d.toString(); });

    child.on('error', (err) => {
      clearTimeout(timer);
      // ✅ CORREÇÃO: Garantir apenas uma resposta
      if (!responded) {
        responded = true;
        res.status(500).json({ error: 'Erro ao iniciar comando', details: String(err) });
      }
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      // ✅ CORREÇÃO: Garantir apenas uma resposta
      if (!responded) {
        responded = true;
        res.json({ 
          stdout: stdout || '', 
          stderr: stderr || '', 
          code, 
          signal,
          timeout: false
        });
      }
    });

  } catch (err) {

    if (!responded) {
      responded = true;
      res.status(500).json({ error: 'Erro interno', details: String(err) });
    }
  }
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Network Tester rodando em http://localhost:${PORT}`);
});
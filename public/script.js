let chart = null;
let latestOutput = '';

function initChart() {
  const ctx = document.getElementById('pingChart').getContext('2d');
  chart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'RTT (ms)',
        data: [],
        tension: 0.3,
        fill: true,
        backgroundColor: 'rgba(96,165,250,0.08)',
        borderColor: 'rgba(96,165,250,0.9)',
        pointRadius: 3
      }]
    },
    options: {
      scales: {
        x: { display: false },
        y: { beginAtZero: true }
      },
      plugins: { legend: { display: false } }
    }
  });
}

function pushToChart(ms) {
  if (!chart) return;
  chart.data.labels.push('');
  chart.data.datasets[0].data.push(ms);
  if (chart.data.labels.length > 20) {
    chart.data.labels.shift();
    chart.data.datasets[0].data.shift();
  }
  chart.update();
}

function resetChart() {
  if (!chart) return;
  chart.data.labels = [];
  chart.data.datasets[0].data = [];
  chart.update();
}

function extractTimes(stdout) {
  const re = /time[=<]\s*([\d,.]+)\s*ms/gi;
  const times = [];
  let m;
  
  // ✅ CORREÇÃO: Reset da regex
  re.lastIndex = 0;
  
  while ((m = re.exec(stdout)) !== null) {
    const val = Number(String(m[1]).replace(',', '.'));
    if (!isNaN(val)) times.push(val);
  }
  return times;
}

function extractPacketLoss(stdout) {
  const lossRe = /(\d+)% packet loss|, (\d+)% packet loss/gi;
  // ✅ CORREÇÃO: Reset da regex
  lossRe.lastIndex = 0;
  const m = lossRe.exec(stdout);
  
  if (m) {
    return m[1] || m[2];
  }
  return null;
}

document.addEventListener('DOMContentLoaded', () => {
  initChart();

  const action = document.getElementById('action');
  const target = document.getElementById('target');
  const count = document.getElementById('count');
  const port = document.getElementById('port');
  const runBtn = document.getElementById('runBtn');
  const runSeqBtn = document.getElementById('runSeqBtn');
  const clearBtn = document.getElementById('clearBtn');
  const output = document.getElementById('output');
  const rttAvg = document.getElementById('rttAvg');
  const lostPack = document.getElementById('lostPack');
  const status = document.getElementById('status');
  const portCol = document.getElementById('port-col');

  function updateUI() {
    const a = action.value;
    const countParent = count.parentElement;
    
    if (a === 'ping') { 
      countParent.style.display = 'block'; 
      portCol.style.display = 'none'; 
    }
    else if (a === 'nc') { 
      countParent.style.display = 'none'; 
      portCol.style.display = 'block'; 
    }
    else { 
      countParent.style.display = 'none'; 
      portCol.style.display = 'none'; 
    }
  }

  action.addEventListener('change', updateUI);
  updateUI();

  async function doRun() {
    const a = action.value;
    const t = target.value.trim();
    const c = Number(count.value) || 4;
    const p = port.value ? Number(port.value) : undefined;

    if (!t) { 
      output.textContent = 'Informe um IP ou host.'; 
      return; 
    }

    // ✅ CORREÇÃO: Feedback específico para cada comando
    if (a === 'traceroute') {
      output.textContent = 'Executando traceroute (pode levar até 1 minuto)...\n';
    } else if (a === 'nslookup') {
      output.textContent = 'Executando consulta DNS...\n';
    } else {
      output.textContent = 'Executando...\n';
    }
    
    status.textContent = 'Executando';
    status.style.color = '#60a5fa';
    rttAvg.textContent = '—';
    lostPack.textContent = '—';

    const payload = { action: a, target: t, count: c };
    if (a === 'nc') payload.port = p;

    try {
      const res = await fetch('/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json();
      
      if (!res.ok) {
        output.textContent = 'Erro: ' + (data.error || JSON.stringify(data));
        status.textContent = 'Erro';
        status.style.color = '#f97373';
        return;
      }

      // ✅ CORREÇÃO: Construir output completo
      latestOutput = '';
      if (data.stdout) latestOutput += data.stdout;
      if (data.stderr) latestOutput += '\nSTDERR:\n' + data.stderr;
      latestOutput += `\n\n(code=${data.code || 'N/A'}, signal=${data.signal || 'N/A'})`;
      
      if (data.timeout) {
        latestOutput += '\n⚠️ COMANDO INTERROMPIDO POR TIMEOUT';
      }
      
      output.textContent = latestOutput;

      // ✅ CORREÇÃO: Processar apenas para ping
      if (a === 'ping') {
        const times = extractTimes(data.stdout || '');
        
        if (times.length > 0) {
          const avg = (times.reduce((s, x) => s + x, 0) / times.length).toFixed(2);
          rttAvg.textContent = avg + ' ms';
          times.forEach(ms => pushToChart(ms));
        } else {
          rttAvg.textContent = '—';
        }

        const lossPercent = extractPacketLoss(data.stdout || '');
        if (lossPercent !== null) {
          lostPack.textContent = lossPercent + '%';
        } else {
          lostPack.textContent = '—';
        }
      } else {
        // Reset para outros comandos
        rttAvg.textContent = '—';
        lostPack.textContent = '—';
        resetChart();
      }

      status.textContent = 'Pronto';
      status.style.color = '#6ee7b7';

    } catch (err) {
      output.textContent = 'Erro ao conectar com servidor: ' + err.message;
      status.textContent = 'Offline';
      status.style.color = '#f97373';
    }
  }

  runBtn.addEventListener('click', () => doRun());
  
  clearBtn.addEventListener('click', () => {
    output.textContent = '';
    latestOutput = '';
    rttAvg.textContent = '—';
    lostPack.textContent = '—';
    status.textContent = 'Pronto';
    status.style.color = '#6ee7b7';
    resetChart();
  });

  runSeqBtn.addEventListener('click', async () => {
    // ✅ CORREÇÃO: Desabilitar botão durante execução
    runSeqBtn.disabled = true;
    const originalText = runSeqBtn.textContent;
    runSeqBtn.textContent = 'Executando...';
    
    try {
      for (let i = 0; i < 5; i++) {
        await doRun();
        if (i < 4) {
          await new Promise(r => setTimeout(r, 800));
        }
      }
    } finally {
      // ✅ CORREÇÃO: Reativar botão mesmo com erro
      runSeqBtn.disabled = false;
      runSeqBtn.textContent = originalText;
    }
  });

  document.getElementById('downloadReport').addEventListener('click', () => {
    if (!latestOutput) {
      alert('Nenhum resultado disponível para download.');
      return;
    }
    
    const blob = new Blob([latestOutput], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `network-test-${Date.now()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  // ✅ CORREÇÃO: Suporte a tecla Enter
  target.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      doRun();
    }
  });
});
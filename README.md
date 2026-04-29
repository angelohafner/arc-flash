# Arc Flash

Calculadora de energia incidente para estudos de `arc flash`, com duas interfaces no mesmo repositório:

- uma versão em `Python + Streamlit`
- uma versão em `React + Vite + TypeScript`

Os dois fluxos usam a mesma base de dados da planilha `Maximum_clearing_time_cycles.xlsx`.

## Estrutura do Projeto

```text
.
├── app_streamlit.py
├── maximum_clearing_time.py
├── Maximum_clearing_time_cycles.xlsx
├── requirements.txt
├── Dockerfile
├── main.py
├── fem.py
└── typescript/
    ├── src/
    ├── public/
    ├── package.json
    └── vite.config.ts
```

## Versões Disponíveis

### 1. Python + Streamlit

Arquivos principais:

- `app_streamlit.py`: interface principal em Streamlit
- `maximum_clearing_time.py`: lógica de leitura da planilha, interpolação e cálculo
- `Maximum_clearing_time_cycles.xlsx`: dados-base

### 2. React + Vite + TypeScript

Pasta:

- `typescript/`

Arquivos principais:

- `typescript/src/App.tsx`: interface React
- `typescript/src/maximumClearingTime.ts`: porta da lógica para TypeScript
- `typescript/public/Maximum_clearing_time_cycles.xlsx`: planilha servida ao frontend

## Como Rodar a Versão Python

### Requisitos

- Python 3.12+ recomendado

### Instalação

```bash
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

### Execução

```bash
streamlit run app_streamlit.py
```

## Como Rodar a Versão React + TypeScript

### Requisitos

- Node.js 20+ recomendado
- npm

### Instalação

```bash
cd typescript
npm install
```

### Desenvolvimento

```bash
npm run dev
```

O Vite mostrará a URL local no terminal, normalmente:

```text
http://127.0.0.1:3000/
```

### Build de Produção

```bash
cd typescript
npm run build
npm run preview
```

## Lógica de Cálculo

O cálculo segue este fluxo:

1. leitura da faixa de tensão selecionada na planilha
2. separação das curvas por corrente de curto-circuito
3. ajuste linear para cada curva
4. interpolação dos coeficientes para a corrente informada
5. cálculo da energia incidente para o tempo de atuação
6. correção pela distância real de trabalho

## Validações Implementadas

As versões atuais validam:

- faixa de corrente compatível com os dados disponíveis
- distância mínima de trabalho em função do comprimento do arco
- coerência básica dos dados lidos da planilha

## Observações

- `main.py` e `fem.py` são arquivos auxiliares e de exploração.
- O `Dockerfile` está voltado para a versão Streamlit.
- A pasta `typescript/` contém a versão frontend moderna do mesmo cálculo.

## Repositório

Repositório GitHub:

- [angelohafner/arc-flash](https://github.com/angelohafner/arc-flash)

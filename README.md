# 픽노트 · 프로 경기 드래프트 비교 1.0

스플릿, 패치 또는 날짜 구간 두 개를 정해 챔피언 선택률과 승률이 어떻게 달라졌는지 비교합니다. 같은 포지션에서 만난 상대, 15분 골드 우위와 최종 승리의 관계, 특정 선택을 뺐을 때의 차이를 함께 볼 수 있습니다.

**[설치 없이 픽노트 열기 · PickNote.html](portable/PickNote.html)** · 79 KiB

GitHub 파일 화면에서 **Download raw file**을 눌러 저장하고 브라우저로 여세요. 첫 실행에는 합성 경기만 사용합니다. 분석할 다른 자료는 CSV로 불러오세요. [SHA-256](portable/SHA256SUMS.txt)으로 파일을 확인할 수 있습니다.

## 파일 하나로 시작

현대적인 데스크톱 브라우저에서 `index.html`을 엽니다. 이동할 때는 `node build.cjs`로 만든 **`dist/PickNote.html` 하나**만 가져가면 됩니다. 브라우저에서 분석할 때는 Python, Node.js, 외부 API, 서버가 필요 없습니다.

1. 첫 화면에서는 직접 만든 가상 경기 480개로 시작합니다. 실제 분석은 **경기 CSV 열기** 또는 파일을 화면에 끌어다 놓는 방식으로 시작하세요.
2. 이 저장소의 2023년 분석에는 `2023_LoL_match_data.csv`를 고르세요. `2023_LoL_match_data_m.csv`에는 경기 ID가 비어 있는 119,602행이 있습니다. 전체 분석에는 적합하지 않습니다.
3. 리그와 비교 기준을 고르고 A와 B를 설정합니다. 예를 들어 LCK의 Spring과 Summer입니다. 분석 범위를 더 좁히려면 일반 경기·플레이오프, 완전 기록만, 포지션을 지정하세요.
4. **선택과 승률**에서 검색, 최소 표본과 정렬을 사용하세요. 기본은 어느 한쪽에서 11회 이상 선택된 챔피언입니다. **양쪽 모두**로 적은 표본을 더 걸러낼 수 있습니다.
5. 이름을 누르면 금지 횟수, 유효 경기 수, 승률 구간과 상대별 전적이 나옵니다. **포지션 우위**에서 챔피언을 골라 해당 선택이 등장한 경기 전체를 빼고 다시 계산합니다.
6. CSV는 필터에 맞는 전체 목록, 같은 포지션 맞대결, 포지션 우위 표에서 각각 저장합니다. 인쇄에는 현재 페이지와 선택 항목이 들어갑니다. 원본 파일은 변경하지 않습니다.

브라우저에서는 현재 탭의 웹 워커로 파일을 나눠 읽습니다. 로컬 저장소나 원격 서비스에 자료를 보관하지 않습니다. 큰 파일은 도중에 취소할 수 있고 형식 검사에 실패하면 기존 분석을 유지합니다. 초기화 또는 창 닫기 후에는 파일을 다시 여세요.

## 분석 규칙

| 항목 | 계산 |
| --- | --- |
| 선택률 | 해당 포지션에서 선택한 경기 수 ÷ 구간의 전체 경기 수. 전체 포지션을 합산하면 한 경기당 10번의 선택이 있습니다. |
| 변화 | B 선택률 − A 선택률을 퍼센트포인트로 표시합니다. 두 구간의 경기 수가 달라도 비교할 수 있습니다. |
| 승률 | 해당 선택의 승리 수 ÷ 선택 경기 수입니다. 선택 수 0이면 승률과 변화는 결측입니다. [윌슨 95% 구간](https://www.itl.nist.gov/div898/software/dataplot/refman1/auxillar/propconf.htm)을 함께 제공합니다. |
| 금지율 | 양쪽의 서로 다른 금지 10개가 기록되고 선택 목록과 겹치지 않는 경기만 분모에 넣습니다. 포지션을 특정하지 않습니다. |
| 15분 골드 우위 | 같은 포지션에서 양쪽의 15분 골드 차이가 반대 부호로 일치할 때 앞선 진영의 승리 비율입니다. 동률·누락은 별도로 셉니다. |
| 제외 후 비교 | 특정 선택이 어느 진영·포지션에든 등장한 경기를 통째로 빼고 다시 계산합니다. 분모도 함께 바뀝니다. |

각 포지션에는 경기마다 승리 행과 패배 행이 하나씩 있어 전체 승률은 50%입니다. 이 도구는 경기 중간의 우위와 승리의 연관성을 봅니다. 반복 대진, 팀 수준, 경기 길이와 패치 차이를 통제하지 않습니다. 인과 효과나 다음 경기 결과를 예측할 수 없습니다.

### CSV 형식

[Oracle’s Elixir 경기 자료](https://lol.timsevenhuysen.com/matchdata/)와 같은 형태의 UTF-8 쉼표 구분 파일입니다. 필수 열은 `gameid, league, date, position, side, result, champion`입니다. 날짜는 YYYY-MM-DD 기준입니다. 시각까지 있는 경우 날짜 부분을 사용합니다. 같은 파일의 모든 경기 ID는 고유해야 하며 한 경기 안에서는 ID가 같아야 합니다.

- 각 진영 Blue·Red의 top, jng, mid, bot, sup 행을 모두 사용합니다. 팀 합계인 team 행은 금지 통계에만 필요합니다. 선수와 팀 이름은 읽을 필요가 없습니다. 중복 선택, 포지션 충돌, 날짜나 승패 불일치는 경기 단위로 제외합니다.
- 추가 열은 `split, patch, playoffs, datacompleteness, golddiffat15, gamelength, ban1`부터 `ban5`까지입니다. `datacompleteness`가 없거나 `complete`가 아닌 경기는 부분 기록으로 표시합니다. 분석하려면 두 스플릿, 두 패치, 서로 다른 두 날짜 중 한 조건을 충족해야 합니다.
- 최대 128 MiB, 26만 행, 35,000경기입니다. **자료 검사**에서 제외 내역을 볼 수 있습니다. 대회에서 같은 챔피언을 중복 선택할 수 있거나 금지 개수가 다른 규칙은 지원하지 않습니다.
- 원자료의 사용과 상업적 재배포 권한은 직접 확인해야 합니다. 독립 실행 HTML은 실제 경기 CSV, 게임 그림이나 로고를 포함하지 않습니다.

### 기존 데이터 검산

원본은 2023년 1월 10일부터 9월 3일까지 46개 리그의 9,976경기입니다. 이 중 LCK Spring 251경기, Summer 236경기, 두 구간에서 등장한 챔피언 122개, 최소 11회 필터 적용 후 67개가 남습니다. 팀명이 불명확해도 진영과 선택이 온전하면 포함합니다. LPL의 해당 기간에는 15분 골드가 없어 우위 비율은 계산되지 않습니다.

## 터미널과 Jupyter

Node.js 22.13 이상에서 설치 과정 없이 명령을 실행할 수 있습니다. 파일 경로를 지정하지 않으면 가상 예시를 사용합니다. 기존 출력 파일을 덮어쓰지 않습니다.

```sh
node compare.cjs --help
node compare.cjs --input 2023_LoL_match_data.csv --list
node compare.cjs --input 2023_LoL_match_data.csv --league LCK --type split --a Spring --b Summer --out picks.csv
node compare.cjs --input 2023_LoL_match_data.csv --league LCK --role mid --min 5 --both --out mid.csv
node compare.cjs --input 2023_LoL_match_data.csv --league LCK --table leads --out leads.csv
```

기존 `LeagueStats_1.ipynb`의 탐색 기록은 그대로 유지했습니다. [PickNote.ipynb](PickNote.ipynb)는 Python 3.11 이상과 Node.js를 사용할 수 있는 Jupyter 환경에서 실행하세요. 선택률 변화, 포지션별 우위, 맞대결을 계산하고 원본에서 독립 집계한 경기·선택·승리 수와 비교합니다.

## 개발 검사

```sh
node build.cjs
npm test
npm ci
npx playwright install chromium firefox webkit
npm run test:browser
ENGINE=firefox npm run test:browser
ENGINE=webkit npm run test:browser
PICKNOTE_SOURCE=1 npm run test:browser
```

기존 Chrome을 쓰려면 `PLAYWRIGHT_CHANNEL=chrome`을 설정하세요. 자동 검사는 합성 경기만 사용합니다. 파일은 한 번에 1 MiB씩 읽어 별도 스레드에서 분석합니다. 읽기를 취소하면 직전 결과를 그대로 사용합니다.

## 단일 파일 확인

`portable` 폴더에서 `sha256sum -c SHA256SUMS.txt`를 실행합니다. macOS에서는 `shasum -a 256 -c SHA256SUMS.txt`를 사용할 수 있습니다. Windows PowerShell에서는 `Get-FileHash .\PickNote.html -Algorithm SHA256`의 결과를 대조하세요.

소스를 바꿨다면 위의 개발 환경을 준비한 뒤 저장소 루트에서 `node build.cjs`로 다시 만드세요. 새 `dist/PickNote.html`을 점검한 다음 배포용 파일과 체크섬을 함께 갱신합니다.

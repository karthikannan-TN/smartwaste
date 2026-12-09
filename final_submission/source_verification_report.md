# Source Verification Report — SmartWaste AI Literature Review

All bibliographic references, datasets, and global waste statistics cited in `SmartWaste_AI_SOTA_Final.docx` and `SmartWaste_AI_Presentation_Final.pptx` were verified directly against primary scholarly registries (**Crossref REST API**, **OpenAlex API**, **DataCite API**) and scholarly search indexing on **2026-12-01**. No synthetic citations, unverified DOIs, or unsupported accuracy claims are included.

## 1. Dataset & Global Benchmarks

| Ref | Author / Organization (Year) | Title | DOI / Venue | Verification Status | Verified Key Notes |
| --- | --- | --- | --- | --- | --- |
| [1] | Kaza et al. (2018) | *What a Waste 2.0: A Global Snapshot of Solid Waste Management to 2050* | `10.1596/978-1-4648-1329-0` (World Bank) | Verified via Crossref + OpenAlex | Global waste baseline 2.01B t/yr (projected 3.40B t/yr by 2050). |
| [2] | UNEP & ISWA (2024) | *Global Waste Management Outlook 2024: Beyond an age of waste* | `10.59117/20.500.11822/44939` (UNEP) | Verified via Crossref + OpenAlex | Joint UNEP/ISWA global MSW assessment and scenario outlook. |
| [19] | Amorim Ribeiro, A. (2025) | *Ultra Sound Garbage Bin Sensor Reading Records* | `10.5281/zenodo.14988663` (Zenodo) | Verified via DataCite + OpenAlex + Local Inspection | 484 bins, `INFO.csv`, Corrected & UnCorrected `fill`/`recs` pairs, `Avg_Dist` & `Spearman`. |

## 2. Core Literature Review Papers (2016–2026)

| Ref | Author(s) & Year | Title | Venue | DOI | Reported Metric Verified in Abstract / Record |
| --- | --- | --- | --- | --- | --- |
| [4] | Kumar et al. (2016) | *IoT based smart garbage alert system using Arduino UNO* | IEEE TENCON, pp. 1028–1034 | `10.1109/TENCON.2016.7848162` | Verified; prototype alert & RFID clearance verification (no ML accuracy metric claimed). |
| [5] | Lozano et al. (2018) | *Smart Waste Collection System with Low Consumption LoRaWAN Nodes and Route Optimization* | *Sensors*, 18(5), 1465 | `10.3390/s18051465` | Verified; rural Salamanca field study demonstrating node longevity and route savings vs. static schedules. |
| [6] | Memon et al. (2019) | *IoT based smart garbage monitoring & collection system using WeMos & Ultrasonic sensors* | IEEE iCoMET, pp. 1–6 | `10.1109/ICOMET.2019.8673526` | Verified; real-time ultrasonic bin monitoring prototype (no quantitative ML accuracy reported). |
| [7] | Abuga & Raghava (2021) | *Real-time smart garbage bin mechanism for solid waste management in smart cities* | *Sustainable Cities and Society*, 75, 103347 | `10.1016/j.scs.2021.103347` | Verified via Crossref + scholarly web index; NetLogo multi-agent fuzzy simulation for overflow mitigation. |
| [8] | Ghahramani et al. (2022) | *IoT-Based Route Recommendation for an Intelligent Waste Management System* | *IEEE Internet of Things Journal*, 9(14), 11883–11892 | `10.1109/JIOT.2021.3132126` | Verified via Crossref + OpenAlex; multi-level spatial route optimization benchmark. |
| [9] | Ahmed et al. (2022) | *Forecasting the Status of Municipal Waste in Smart Bins Using Deep Learning* | *Int. J. Environ. Res. Public Health*, 19(24), 16798 | `10.3390/ijerph192416798` | Verified; 1D-CNN `RMSE = 1.12`, LSTM `MAPE = 1.855` (`RMSE = 1.57`), GRU `1.69`, Bi-LSTM `1.54`. |
| [10] | Alexopoulos et al. (2023) | *Deep Learning for Estimating the Fill-Level of Industrial Waste Containers of Metal Scrap* | *Applied Sciences*, 13(4), 2575 | `10.3390/app13042575` | Verified; VGG16 CNN tested on 21,006 industrial images achieving `77.5%–95%` accuracy. |
| [11] | Addas, Khan, & Naseer (2024) | *Waste management 2.0 leveraging internet of things for an efficient and eco-friendly smart city solution* | *PLOS ONE*, 19(7), e0307608 | `10.1371/journal.pone.0307608` | Verified; Lahore pilot (>200M points): `+32%` route efficiency, `-29%` fuel/emissions, `+33%` throughput. |
| [12] | Fauzan et al. (2024) | *Cluster Mapping of Waste Exposure Using DBSCAN Approach* | *JOIV*, 8(2), 751 | `10.62527/joiv.8.2.2475` | Verified; DBSCAN spatial exposure mapping in Bantul Regency achieving Silhouette Coefficient `0.78` (`MinPts=7, Eps=1500`). |
| [13] | Xu, Shirowzhan, & Sepasgozar (2025) | *Spatiotemporal analysis and GIS-based dashboard development for urban household waste* | *Smart and Sustainable Built Environment* | `10.1108/SASBE-08-2023-0229` | Verified; ArcGIS Pro / Insights spatiotemporal Emerging Hotspot Analysis across NSW (2014–2019). |
| [14] | Adeleke & Jen (2025) | *Explainable AI and machine learning-based analysis of municipal solid waste generation rate* | *Waste Management*, 206, 115036 | `10.1016/j.wasman.2025.115036` | Verified via Crossref + scholarly web index; XAI/SHAP + clustering/PCA modeling of MSW rates (`R^2` evaluation, exact numeric `R^2` omitted from abstract so reported qualitatively). |
| [15] | Al Jauhar, Solimun, & Fitriani (2025) | *Application of DBSCAN for Clustering Society Based on Waste Management Behavior* | *BAREKENG*, 19(2), 961–972 | `10.30598/barekengvol19iss2pp961-972` | Verified; 3 density-based waste-behavior clusters achieving Silhouette Index `0.875`. |
| [16] | Santi et al. (2025) | *Clustering Daerah Terdampak Sampah di Indonesia Menggunakan Algoritma DBSCAN* | *Foristek*, 15(1) | `10.54757/fs.v15i1.751` | Verified; regional spatial/volume waste clustering across Indonesian provinces via DBSCAN (qualitative cluster validation reported). |
| [17] | Ogbolumani & Adekoya (2025) | *Intelligent Waste Management Optimization Through Machine Learning Analytics* | *Journal of Science Research and Reviews*, 2(1), 7–26 | `10.70882/josrar.2025.v2i1.25` | Verified; 47 sites / 90 days; SVM/ANN achieved `89%` fill-prediction accuracy, `35%` fewer trips, `-42%` fuel use. |
| [18] | Ryu et al. (2026) | *A Spatial Big Data and Unsupervised Learning Framework for Prioritizing Patrol Areas for Illegal Waste Dumping* | *Buildings*, 16(15), 2924 | `10.3390/buildings16152924` | Verified; 1,137 geocoded complaints; DBSCAN + grid K-means evaluated by Elbow & Silhouette into 4 patrol tiers. |

## 3. Methodological & Validity Index Foundations

| Ref | Author(s) & Year | Title | Venue / DOI | Verification Status |
| --- | --- | --- | --- | --- |
| [3] | Ester et al. (1996) | *A Density-Based Algorithm for Discovering Clusters in Large Spatial Databases with Noise* | *Proc. KDD-96*, pp. 226–231 | Verified via scholarly web search |
| [20] | Caliński & Harabasz (1974) | *A dendrite method for cluster analysis* | *Commun. Stat.*, 3(1), 1–27 (`10.1080/03610927408827101`) | Verified via Crossref + OpenAlex |
| [21] | Davies & Bouldin (1979) | *A Cluster Separation Measure* | *IEEE TPAMI*, PAMI-1(2), 224–227 (`10.1109/TPAMI.1979.4766909`) | Verified via Crossref + OpenAlex |
| [22] | Rousseeuw (1987) | *Silhouettes: A graphical aid to the interpretation and validation of cluster analysis* | *J. Comput. Appl. Math.*, 20, 53–65 (`10.1016/0377-0427(87)90125-7`) | Verified via Crossref + OpenAlex |

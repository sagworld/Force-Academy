import { useSearchParams } from "react-router-dom";
import { FeatureCrudPage } from "../../records/index.js";
import { courseService } from "../services/courseService.js";
import { batchService } from "../../batches/services/batchService.js";
import { useUI } from "../../../app/providers/UIContext.jsx";
import { translate } from "../../../shared/i18n/index.js";

const TABS = [
  ["courses", "Courses", courseService],
  ["batches", "Batches & Classes", batchService],
];

export default function CoursesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { locale, setSearch } = useUI();
  const t = (value) => translate(locale, value);
  const requestedTab = searchParams.get("tab");
  const activeTab = requestedTab === "batches" ? "batches" : "courses";
  const [, activePage, activeService] = TABS.find(([key]) => key === activeTab) || TABS[0];

  function selectTab(nextTab) {
    if (nextTab === activeTab) return;
    setSearch("");
    setSearchParams(nextTab === "courses" ? {} : { tab: nextTab }, { replace: true });
  }

  return (
    <div className="tabbed-records-page">
      <div className="page-tabs" role="tablist" aria-label={t("Courses & batches sections")}>
        {TABS.map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            role="tab"
            aria-selected={activeTab === tabKey}
            className={activeTab === tabKey ? "active" : ""}
            onClick={() => selectTab(tabKey)}
          >
            {t(label)}
          </button>
        ))}
      </div>
      <FeatureCrudPage key={activeTab} page={activePage} service={activeService} />
    </div>
  );
}

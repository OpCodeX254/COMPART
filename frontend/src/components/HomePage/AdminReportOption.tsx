import  { useState, useEffect, useCallback } from "react";
import { apiBaseUrl, authHeaders, readError } from "../../utils/authUtil";
import * as XLSX from "xlsx";

interface Survey {
  id: string;
  name: string;
  createdAt: string;
}

interface ReportData {
  task_1_id: string;
  task_2_id: string;
  task_1_difficult_count: number;
  task_2_difficult_count: number;
  total_comparisons: number;
  task_1_description: string;
  task_2_description: string;
}

export default function AdminReportOption() {
  const [searchResults, setSearchResults] = useState<Survey[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isSearching, setIsSearching] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const debouncedSearch = useCallback(
    async (query: string) => {
      if (!query.trim()) {
        setSearchResults([]);
        return;
      }

      setIsSearching(true);
      try {
        const response = await fetch(
          `${apiBaseUrl}/surveys?name=${encodeURIComponent(query)}`,
          {
            headers: authHeaders(),
          }
        );
        if (!response.ok) throw new Error(await readError(response, "Could not load the data"));
        if (response.ok) {
          const data = await response.json();
          setSearchResults(data);
        }
      } catch (error) {
        console.error("Error searching surveys:", error);
      alert(error instanceof Error ? error.message : "Could not load the data");
      } finally {
        setIsSearching(false);
      }
    },
    []
  );

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      debouncedSearch(searchTerm);
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [searchTerm, debouncedSearch]);

  const handleSurveySelect = async (survey: Survey) => {
    setIsLoading(true);
    try {
      const response = await fetch(
        `${apiBaseUrl}/surveys/${survey.id}/report`,
        {
          headers: authHeaders(),
        }
      );

      if (!response.ok) {
        throw new Error(await readError(response, "Failed to fetch report data"));
      }

      const reportData: ReportData[] = await response.json();
      if (reportData.length === 0) {
        alert(`"${survey.name}" has no answered pairs yet, so there is nothing to export.`);
        return;
      }
      generateExcelReport(reportData, survey.name);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Failed to generate report. Please try again.");
    } finally {
      setIsLoading(false);
      setSearchTerm("");
      setSearchResults([]);
    }
  };

  const generateExcelReport = (data: ReportData[], surveyName: string) => {
    // Transform data for Excel
    const excelData = data.map((item) => ({
      "Task1 Description": item.task_1_description,
      "Task2 Description": item.task_2_description,
      "Total Comparison": item.total_comparisons,
      "Task1 Difficult Count": item.task_1_difficult_count,
      "Task2 Difficult Count": item.task_2_difficult_count,
    }));

    // Create workbook and worksheet
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Report");

    // Set column widths
    const columnWidths = [
      { wch: 50 }, // Task1 Description
      { wch: 50 }, // Task2 Description
      { wch: 20 }, // Total Comparison
      { wch: 25 }, // Task1 Difficult Count
      { wch: 25 }, // Task2 Difficult Count
    ];
    worksheet["!cols"] = columnWidths;

    // Generate filename with timestamp
    const timestamp = new Date().toISOString().split("T")[0];
    const filename = `${surveyName}_report_${timestamp}.xlsx`;

    // Download the file
    XLSX.writeFile(workbook, filename);
  };

  return (
    <div className="container mx-auto p-4 relative">
      <h2 className="text-2xl font-bold mb-4">Reports</h2>
      <div className="bg-white shadow-lg rounded-lg p-6">
        <div className="space-y-6">
          {/* Survey Report Section */}
          <div className="border-b pb-6">
            <h3 className="text-xl font-semibold text-gray-800 mb-2">
              Survey Report
            </h3>
            <p className="text-gray-600 mb-4">
              Search for a survey and click to generate a detailed report. The
              report will be downloaded as an Excel file.
            </p>

            {/* Search Bar */}
            <div className="max-w-2xl">
              <input
                className="shadow appearance-none border rounded w-full py-2 px-3 text-gray-700 leading-tight focus:outline-none focus:shadow-outline"
                type="text"
                placeholder="Search surveys by name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                disabled={isLoading}
              />

              {/* Search Results */}
              {searchTerm && (
                <div className="mt-2 bg-white rounded-lg shadow-lg border border-gray-200 z-40 relative">
                  {isSearching ? (
                    <div className="p-4 text-center text-gray-500">
                      Searching...
                    </div>
                  ) : searchResults.length > 0 ? (
                    <ul className="divide-y divide-gray-200 max-h-64 overflow-y-auto">
                      {searchResults.map((survey) => (
                        <li
                          key={survey.id}
                          onClick={() => handleSurveySelect(survey)}
                          className="p-4 hover:bg-blue-50 cursor-pointer transition-colors duration-150"
                        >
                          <h4 className="font-medium text-gray-900">
                            {survey.name}
                          </h4>
                          <p className="text-sm text-gray-500">
                            Created:{" "}
                            {new Date(survey.createdAt).toLocaleDateString()}
                          </p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="p-4 text-center text-gray-500">
                      No surveys found
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Loading Overlay */}
      {isLoading && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-8">
            <div className="flex flex-col items-center gap-4">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
              <p className="text-gray-700 font-medium">
                Generating report...
              </p>
              <div className="w-64 h-2 bg-gray-200 rounded-full overflow-hidden">
                <div className="h-full bg-blue-600 animate-pulse"></div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

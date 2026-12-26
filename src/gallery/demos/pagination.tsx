import { useState } from "react";
import { Pagination } from "@/components/ui/pagination-clean";

export default function Demo() {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(25);
  return <div style={{ width: 560, maxWidth: "100%" }}><Pagination page={page} onPageChange={setPage} total={1284} pageSize={size} pageSizes={[25, 50, 100]} onPageSizeChange={setSize} /></div>;
}

import "dotenv/config";
import { createServer } from "node:http";
import { createApplication } from "./app";


async function main() {
    try {
        const app = createApplication();
        const server = createServer(app);
        const PORT = 3000;

        server.listen(PORT, () => {
            console.log(`Server is running on ${PORT}`);
        });
    } catch (error) {
        console.error("Error starting http server.", error);
        process.exit(1);
    }
}

main();
